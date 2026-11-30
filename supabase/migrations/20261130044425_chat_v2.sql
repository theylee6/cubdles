-- Messenger v2: voice notes, photos (unlocked after a few messages each, always blurred for the
-- receiver), GIFs, replies, reactions, unsend (original kept for moderators), per-conversation
-- mute and hide, unmatch feedback, and a richer conversation list ("your turn", previews by kind).

-- -----------------------------------------------------------------------------
-- Messages
-- -----------------------------------------------------------------------------
create type public.message_kind as enum ('text', 'voice', 'photo', 'gif');

alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages
  add column kind        public.message_kind not null default 'text',
  add column reply_to_id uuid references public.messages (id) on delete set null,
  add column media_path  text check (media_path is null or char_length(media_path) <= 300),
  add column media       jsonb check (media is null or (jsonb_typeof(media) = 'object' and pg_column_size(media) <= 4096)),
  add column unsent_at   timestamptz;
alter table public.messages alter column body set default '';
alter table public.messages add constraint messages_body_check check (
  char_length(body) <= 2000
  and (unsent_at is not null or kind <> 'text' or char_length(body) >= 1)
  and (kind = 'text' or char_length(body) <= 500)
);
create index messages_reply_idx on public.messages (reply_to_id) where reply_to_id is not null;
comment on column public.messages.media is 'voice: {duration_ms, waveform[]}; photo: {width, height}; gif: {url, width, height, title}';
comment on column public.messages.unsent_at is 'Unsent by the sender: content is blanked here and kept in private.unsent_messages for moderators.';

-- What the sender removed, kept so reports still work (Bumble/Tinder "unmatch to hide" lesson).
create table private.unsent_messages (
  message_id uuid primary key references public.messages (id) on delete cascade,
  body       text not null,
  media_path text,
  media      jsonb,
  unsent_at  timestamptz not null default now()
);
revoke all on private.unsent_messages from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Private bucket for chat media. Members upload into their match folder; nobody reads directly:
-- the app hands out short-lived signed links after checking the conversation.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 8388608, array['image/webp', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "chat media: members upload into their own match folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and (select private.in_active_match(((storage.foldername(name))[1])::uuid))
  );
create policy "chat media: moderators read" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-media' and (select private.has_staff_role('moderator')));
create policy "chat media: sender deletes own upload" on storage.objects
  for delete to authenticated
  using (bucket_id = 'chat-media' and (storage.foldername(name))[2] = (select auth.uid())::text);

-- -----------------------------------------------------------------------------
-- Reactions: one per person per message (tap again to change or remove).
-- -----------------------------------------------------------------------------
create table public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  match_id   uuid not null references public.matches (id) on delete cascade,
  emoji      text not null check (emoji in ('❤️', '🤗', '😂', '😮', '🥺', '🔥', '👍')),
  created_at timestamptz not null default now(),
  primary key (message_id, profile_id)
);
create index message_reactions_match_idx on public.message_reactions (match_id);
create index message_reactions_profile_idx on public.message_reactions (profile_id);
alter table public.message_reactions enable row level security;
revoke all on public.message_reactions from anon, authenticated;
grant select on public.message_reactions to authenticated;
create policy message_reactions_select on public.message_reactions for select to authenticated
  using ((select private.in_active_match(match_id)));

-- -----------------------------------------------------------------------------
-- Per-member conversation settings
-- -----------------------------------------------------------------------------
create table public.conversation_settings (
  match_id    uuid not null references public.matches (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  muted_until timestamptz,
  hidden_at   timestamptz,
  updated_at  timestamptz not null default now(),
  primary key (match_id, profile_id)
);
create index conversation_settings_profile_idx on public.conversation_settings (profile_id);
alter table public.conversation_settings enable row level security;
revoke all on public.conversation_settings from anon, authenticated;
grant select on public.conversation_settings to authenticated;
create policy conversation_settings_select on public.conversation_settings for select to authenticated
  using (profile_id = (select auth.uid()));

-- Why someone unmatched (optional; helps spot bad actors).
create type public.unmatch_feedback as enum ('no_spark', 'met_someone', 'not_responding', 'made_uncomfortable', 'other');
alter table public.matches add column unmatch_feedback public.unmatch_feedback;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
-- Photos unlock once both people have sent at least 3 messages in the conversation.
create or replace function private.photos_unlocked(p_match_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select bool_and(n >= 3) and count(*) = 2
    from (
      select x.sender_id, count(*) as n
      from public.messages x
      where x.match_id = p_match_id and x.unsent_at is null
      group by x.sender_id
    ) s
  ), false)
$$;

-- -----------------------------------------------------------------------------
-- Writing
-- -----------------------------------------------------------------------------
drop function if exists public.send_message(uuid, text, uuid);

create or replace function public.send_message(
  p_match_id uuid,
  p_body text,
  p_client_id uuid,
  p_kind public.message_kind default 'text',
  p_reply_to uuid default null,
  p_media_path text default null,
  p_media jsonb default null
)
returns public.messages language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  m public.matches;
  other uuid;
  clean text;
  kind public.message_kind := coalesce(p_kind, 'text');
  media jsonb;
  existing public.messages;
  result public.messages;
  wf jsonb;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_client_id is null then
    raise exception 'invalid_message' using errcode = 'check_violation';
  end if;

  -- A retry of a message that already went through returns the original.
  select * into existing from public.messages where sender_id = me and client_id = p_client_id;
  if existing.id is not null then
    return existing;
  end if;

  select * into m from public.matches where id = p_match_id and me in (user_a, user_b);
  if m.id is null or m.ended_at is not null then
    raise exception 'conversation_closed' using errcode = 'check_violation';
  end if;
  other := case when m.user_a = me then m.user_b else m.user_a end;

  if private.is_blocked_between(me, other) then
    raise exception 'conversation_closed' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.profiles where id = me and status in ('active', 'paused')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = other and status in ('active', 'paused')) then
    raise exception 'recipient_unavailable' using errcode = 'check_violation';
  end if;

  -- Strip control characters (keep newlines and tabs), collapse runs of blank lines, trim.
  clean := btrim(regexp_replace(regexp_replace(coalesce(p_body, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'), '\n{3,}', E'\n\n', 'g'), E' \t\n\r');
  if kind = 'text' and char_length(clean) = 0 then
    raise exception 'empty_message' using errcode = 'check_violation';
  end if;
  if char_length(clean) > (case when kind = 'text' then 2000 else 500 end) then
    raise exception 'message_too_long' using errcode = 'check_violation';
  end if;

  if p_reply_to is not null and not exists (select 1 from public.messages r where r.id = p_reply_to and r.match_id = m.id) then
    raise exception 'invalid_message' using errcode = 'check_violation';
  end if;

  -- Validate each kind's attachment. Media files must already be in this match's folder.
  if kind = 'text' then
    if p_media_path is not null or p_media is not null then
      raise exception 'invalid_message' using errcode = 'check_violation';
    end if;
  elsif kind = 'gif' then
    if p_media_path is not null
       or coalesce(p_media ->> 'url', '') !~ '^https://(media[0-9]*|i)\.giphy\.com/[A-Za-z0-9/._-]+\.(gif|webp)$'
       or coalesce((p_media ->> 'width')::int, 0) not between 1 and 2000
       or coalesce((p_media ->> 'height')::int, 0) not between 1 and 2000 then
      raise exception 'invalid_message' using errcode = 'check_violation';
    end if;
    media := jsonb_build_object('url', p_media ->> 'url', 'width', (p_media ->> 'width')::int, 'height', (p_media ->> 'height')::int,
                                'title', left(coalesce(p_media ->> 'title', ''), 120));
  else
    if p_media_path is null
       or p_media_path !~ ('^' || m.id::text || '/' || me::text || '/[0-9a-f-]{36}\.(webp|webm|m4a|ogg|mp3)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-media' and o.name = p_media_path)
       or exists (select 1 from public.messages x where x.media_path = p_media_path) then
      raise exception 'invalid_media' using errcode = 'check_violation';
    end if;
    if kind = 'voice' then
      wf := coalesce(p_media -> 'waveform', '[]'::jsonb);
      if p_media_path !~ '\.(webm|m4a|ogg|mp3)$'
         or coalesce((p_media ->> 'duration_ms')::int, 0) not between 500 and 60500
         or jsonb_typeof(wf) <> 'array' or jsonb_array_length(wf) > 64
         or exists (select 1 from jsonb_array_elements(wf) e where jsonb_typeof(e) <> 'number' or e::numeric < 0 or e::numeric > 1) then
        raise exception 'invalid_media' using errcode = 'check_violation';
      end if;
      media := jsonb_build_object('duration_ms', (p_media ->> 'duration_ms')::int, 'waveform', wf);
    else -- photo
      if p_media_path !~ '\.webp$'
         or coalesce((p_media ->> 'width')::int, 0) not between 1 and 4000
         or coalesce((p_media ->> 'height')::int, 0) not between 1 and 4000 then
        raise exception 'invalid_media' using errcode = 'check_violation';
      end if;
      if not private.photos_unlocked(m.id) then
        raise exception 'photos_locked' using errcode = 'check_violation';
      end if;
      if (select count(*) from public.messages x where x.sender_id = me and x.kind = 'photo' and x.created_at > now() - interval '1 day') >= 20 then
        raise exception 'rate_limited' using errcode = 'check_violation';
      end if;
      media := jsonb_build_object('width', (p_media ->> 'width')::int, 'height', (p_media ->> 'height')::int);
    end if;
  end if;

  -- Flood protection: 20 messages a minute, 500 a day.
  if (select count(*) from public.messages where sender_id = me and created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.messages where sender_id = me and created_at > now() - interval '1 day') >= 500 then
    raise exception 'rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.messages (match_id, sender_id, body, client_id, kind, reply_to_id, media_path, media)
  values (m.id, me, clean, p_client_id, kind, p_reply_to, p_media_path, media)
  returning * into result;

  update public.matches set last_message_at = result.created_at where id = m.id;

  -- Sending a message means you've read everything before it, and un-hides the chat for you.
  insert into public.match_reads (match_id, profile_id, last_read_at)
  values (m.id, me, result.created_at)
  on conflict (match_id, profile_id) do update set last_read_at = greatest(public.match_reads.last_read_at, excluded.last_read_at);
  update public.conversation_settings set hidden_at = null, updated_at = now() where match_id = m.id and profile_id = me and hidden_at is not null;

  return result;
end $$;

-- Unsend your own message within 15 minutes. It disappears for both people; moderators keep a copy.
create or replace function public.unsend_message(p_message_id uuid)
returns public.messages language plpgsql volatile security definer set search_path = '' as $$
declare
  x public.messages;
  result public.messages;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into x from public.messages where id = p_message_id and sender_id = auth.uid() for update;
  if x.id is null or not private.in_active_match(x.match_id) then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;
  if x.unsent_at is not null then
    return x;
  end if;
  if x.created_at < now() - interval '15 minutes' then
    raise exception 'too_late_to_unsend' using errcode = 'check_violation';
  end if;
  insert into private.unsent_messages (message_id, body, media_path, media) values (x.id, x.body, x.media_path, x.media)
  on conflict (message_id) do nothing;
  update public.messages set body = '', media_path = null, media = null, unsent_at = now() where id = x.id returning * into result;
  delete from public.message_reactions where message_id = x.id;
  return result;
end $$;

-- React to a message in your conversation (null removes your reaction).
create or replace function public.react_to_message(p_message_id uuid, p_emoji text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  x public.messages;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into x from public.messages where id = p_message_id;
  if x.id is null or not private.in_active_match(x.match_id) or x.unsent_at is not null then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;
  if p_emoji is null then
    delete from public.message_reactions where message_id = x.id and profile_id = auth.uid();
  else
    insert into public.message_reactions (message_id, profile_id, match_id, emoji)
    values (x.id, auth.uid(), x.match_id, p_emoji)
    on conflict (message_id, profile_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;

-- Mute (until a time, or 'forever' as far future) and hide/unhide a conversation for yourself.
create or replace function public.set_conversation_settings(p_match_id uuid, p_muted_until timestamptz, p_hidden boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.in_active_match(p_match_id) then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;
  insert into public.conversation_settings (match_id, profile_id, muted_until, hidden_at, updated_at)
  values (p_match_id, auth.uid(), p_muted_until, case when p_hidden then now() end, now())
  on conflict (match_id, profile_id) do update
    set muted_until = excluded.muted_until,
        hidden_at = case when p_hidden then coalesce(public.conversation_settings.hidden_at, now()) end,
        updated_at = now();
end $$;

-- Unmatch, optionally saying why.
drop function if exists public.unmatch(uuid);
create or replace function public.unmatch(p_match_id uuid, p_feedback public.unmatch_feedback default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  m public.matches;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into m from public.matches where id = p_match_id and me in (user_a, user_b) for update;
  if m.id is null then
    raise exception 'match_not_found' using errcode = 'check_violation';
  end if;
  if m.ended_at is not null then
    return;
  end if;
  update public.matches set ended_at = now(), ended_by = me, ended_reason = 'unmatch', unmatch_feedback = p_feedback where id = m.id;
  delete from public.likes where (from_id = m.user_a and to_id = m.user_b) or (from_id = m.user_b and to_id = m.user_a);
end $$;

-- -----------------------------------------------------------------------------
-- Reading
-- -----------------------------------------------------------------------------
-- What the chat screen needs besides messages.
create or replace function public.chat_state(p_match_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.in_active_match(p_match_id) then jsonb_build_object(
    'photos_unlocked', private.photos_unlocked(p_match_id),
    'my_messages', (select count(*) from public.messages x where x.match_id = p_match_id and x.sender_id = auth.uid() and x.unsent_at is null),
    'their_messages', (select count(*) from public.messages x where x.match_id = p_match_id and x.sender_id <> auth.uid() and x.unsent_at is null),
    'muted_until', (select s.muted_until from public.conversation_settings s where s.match_id = p_match_id and s.profile_id = auth.uid()),
    'hidden', coalesce((select s.hidden_at is not null from public.conversation_settings s where s.match_id = p_match_id and s.profile_id = auth.uid()), false)
  ) end
$$;

drop function if exists public.unread_conversations_count();
drop function if exists public.my_conversations();

create or replace function public.my_conversations()
returns table (
  match_id uuid,
  other_id uuid,
  matched_at timestamptz,
  last_message_at timestamptz,
  last_message_preview text,
  last_message_mine boolean,
  last_message_kind public.message_kind,
  unread_count integer,
  muted boolean,
  hidden boolean
)
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() as id),
  mine as (
    select m.*, case when m.user_a = me.id then m.user_b else m.user_a end as other
    from public.matches m, me
    where m.ended_at is null and me.id in (m.user_a, m.user_b)
  )
  select
    c.id,
    c.other,
    c.created_at,
    c.last_message_at,
    case
      when lm.unsent_at is not null then 'Message unsent'
      when lm.kind = 'voice' then 'Voice note'
      when lm.kind = 'photo' then 'Photo'
      when lm.kind = 'gif' then 'GIF'
      else left(lm.body, 140)
    end,
    lm.sender_id = (select id from me),
    lm.kind,
    (
      select count(*)::int from public.messages x
      where x.match_id = c.id and x.sender_id = c.other and x.unsent_at is null
        and x.created_at > coalesce((select r.last_read_at from public.match_reads r where r.match_id = c.id and r.profile_id = (select id from me)), '-infinity')
    ),
    coalesce(cs.muted_until > now(), false),
    -- Hidden until something new arrives after hiding.
    coalesce(cs.hidden_at is not null and coalesce(c.last_message_at, c.created_at) <= cs.hidden_at, false)
  from mine c
  join public.profiles p on p.id = c.other and p.status in ('active', 'paused')
  left join public.conversation_settings cs on cs.match_id = c.id and cs.profile_id = (select id from me)
  left join lateral (
    select x.body, x.sender_id, x.kind, x.unsent_at from public.messages x where x.match_id = c.id order by x.created_at desc, x.id desc limit 1
  ) lm on true
  where not private.is_blocked_between((select id from me), c.other)
  order by coalesce(c.last_message_at, c.created_at) desc
  limit 200
$$;

-- Number of conversations with unread messages (for the nav badge). Muted and hidden ones don't count.
create or replace function public.unread_conversations_count()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.my_conversations() c where c.unread_count > 0 and not c.muted and not c.hidden
$$;

-- -----------------------------------------------------------------------------
-- Notifications respect mute
-- -----------------------------------------------------------------------------
create or replace function private.queue_message_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
begin
  select case when m.user_a = new.sender_id then m.user_b else m.user_a end into recipient
  from public.matches m where m.id = new.match_id;
  if recipient is not null and not exists (
    select 1 from public.conversation_settings s
    where s.match_id = new.match_id and s.profile_id = recipient and s.muted_until > now()
  ) then
    insert into public.notification_outbox (profile_id, kind, ref_id, send_after, channel)
    values (recipient, 'message', new.match_id, now() + interval '10 minutes', 'email'),
           (recipient, 'message', new.match_id, now() + interval '30 seconds', 'push')
    on conflict do nothing;
  end if;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Moderators see unsent content and attachments in reports
-- -----------------------------------------------------------------------------
create or replace function public.staff_report_detail(p_report uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.reports;
  result jsonb;
begin
  perform private.require_moderator();
  select * into r from public.reports where id = p_report;
  if r.id is null then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;

  select jsonb_build_object(
    'report', to_jsonb(r),
    'reported', (select jsonb_build_object('id', p.id, 'name', p.display_name, 'status', p.status, 'status_reason', p.status_reason,
                   'joined_at', p.created_at, 'country_code', p.country_code)
                 from public.profiles p where p.id = r.reported_id),
    'reporter', (select jsonb_build_object('id', p.id, 'name', p.display_name, 'status', p.status)
                 from public.profiles p where p.id = r.reporter_id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('reason', x.reason, 'status', x.status, 'created_at', x.created_at) order by x.created_at desc), '[]')
                from public.reports x where x.reported_id = r.reported_id and x.id <> r.id),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.storage_path, 'status', ph.moderation_status) order by ph.position), '[]')
               from public.photos ph where ph.profile_id = r.reported_id),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', x.id, 'sender_id', x.sender_id, 'created_at', x.created_at, 'kind', x.kind,
                    'body', coalesce(u.body, x.body),
                    'media_path', coalesce(u.media_path, x.media_path),
                    'media', coalesce(u.media, x.media),
                    'unsent', x.unsent_at is not null) order by x.created_at), '[]')
                 from (select x.* from public.messages x join public.matches m on m.id = x.match_id
                       where r.reporter_id is not null and r.reported_id is not null
                         and m.user_a = least(r.reporter_id, r.reported_id) and m.user_b = greatest(r.reporter_id, r.reported_id)
                       order by x.created_at desc limit 100) x
                 left join private.unsent_messages u on u.message_id = x.id)
  ) into result;

  perform public.write_audit_log('report.view', 'report', r.id::text, null, jsonb_build_object('messages_viewed', jsonb_array_length(result->'messages')));
  return result;
end $$;

-- Orphaned chat media (uploads never sent, or whose conversation was deleted) joins the daily sweep.
create or replace function public.orphaned_storage_files(p_limit integer default 500)
returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  (
    select o.bucket_id::text, o.name::text from storage.objects o
    where o.bucket_id = 'profile-photos' and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.photos ph where ph.storage_path = o.name)
    limit least(greatest(coalesce(p_limit, 500), 1), 1000)
  )
  union all
  (
    select o.bucket_id::text, o.name::text from storage.objects o
    where o.bucket_id = 'verification-selfies' and o.created_at < now() - interval '2 days'
      and not exists (select 1 from public.verification_requests v where v.storage_path = o.name and v.status = 'pending')
    limit least(greatest(coalesce(p_limit, 500), 1), 1000)
  )
  union all
  (
    select o.bucket_id::text, o.name::text from storage.objects o
    where o.bucket_id = 'chat-media' and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.messages x where x.media_path = o.name)
      and not exists (select 1 from private.unsent_messages u where u.media_path = o.name)
    limit least(greatest(coalesce(p_limit, 500), 1), 1000)
  )
$$;
revoke all on function public.orphaned_storage_files(integer) from public, anon, authenticated;
grant execute on function public.orphaned_storage_files(integer) to service_role;

-- Server-only: can this member open this attachment? (Used before handing out a signed link.)
create or replace function public.chat_media_allowed(p_profile uuid, p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.messages x join public.matches m on m.id = x.match_id
    where x.media_path = p_path and x.unsent_at is null and m.ended_at is null and p_profile in (m.user_a, m.user_b)
      and not private.is_blocked_between(m.user_a, m.user_b)
  )
$$;
create index messages_media_path_idx on public.messages (media_path) where media_path is not null;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.send_message(uuid, text, uuid, public.message_kind, uuid, text, jsonb) from public, anon;
revoke all on function public.unsend_message(uuid), public.react_to_message(uuid, text),
  public.set_conversation_settings(uuid, timestamptz, boolean), public.unmatch(uuid, public.unmatch_feedback),
  public.chat_state(uuid), public.my_conversations(), public.unread_conversations_count() from public, anon;
grant execute on function public.send_message(uuid, text, uuid, public.message_kind, uuid, text, jsonb),
  public.unsend_message(uuid), public.react_to_message(uuid, text),
  public.set_conversation_settings(uuid, timestamptz, boolean), public.unmatch(uuid, public.unmatch_feedback),
  public.chat_state(uuid), public.my_conversations(), public.unread_conversations_count() to authenticated;
revoke all on function public.chat_media_allowed(uuid, text) from public, anon, authenticated;
grant execute on function public.chat_media_allowed(uuid, text) to service_role;
revoke all on function private.photos_unlocked(uuid) from public, anon;
grant execute on function private.photos_unlocked(uuid) to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;
-- Live updates for unsends (UPDATE events) need the full row.
alter table public.messages replica identity full;
alter table public.message_reactions replica identity full;
