-- Free launch and trust upgrades:
--   1. Everyone gets the full product for free (entitlements are data; paid plans stay dormant).
--   2. Bans stick: a banned email can't come back as a "new" member; banned members can still erase their data.
--   3. Contact form flood control (direct API calls can't bypass the app's limit) + a staff support inbox.
--   4. Staff tools: member search, member detail, and a watchlist of automatic risk signals.
--   5. "Did you meet?" feedback after a confirmed date (feeds safety and, later, matching).
--   6. Notifications people actually want: new likes, date proposed/confirmed, profile live, photo not approved.

-- -----------------------------------------------------------------------------
-- 1. Free launch: the free plan includes everything we've built. Plus stays defined for later.
-- -----------------------------------------------------------------------------
update public.entitlements e
   set limit_value = v.lim, period = v.per
  from public.plans p,
       (values ('daily_likes', 100, 'day'),      -- anti-spam ceiling, not a paywall
               ('super_likes', 3, 'week'),
               ('see_likes', null::int, null),
               ('advanced_filters', null, null),
               ('undo', null, null),
               ('incognito', null, null),
               ('note_with_like', null, null),
               ('boosts', 0, null)) as v(k, lim, per)
 where e.plan_id = p.id and p.code = 'free' and e.feature_key = v.k;

-- -----------------------------------------------------------------------------
-- 2. Ban evasion
-- -----------------------------------------------------------------------------
create table private.banned_identities (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  reason     text,
  banned_at  timestamptz not null default now()
);
revoke all on private.banned_identities from public, anon, authenticated;

create or replace function private.email_hash(p_email text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(lower(btrim(p_email)), 'sha256'), 'hex')
$$;

-- Remember (as a one-way hash) the email of anyone banned; forget it if staff lift the ban.
create or replace function private.track_ban()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  em text;
begin
  select u.email into em from auth.users u where u.id = new.id;
  if em is null then
    return new;
  end if;
  if new.status = 'banned' and old.status is distinct from 'banned' then
    insert into private.banned_identities (email_hash, reason) values (private.email_hash(em), new.status_reason)
    on conflict (email_hash) do nothing;
  elsif old.status = 'banned' and new.status not in ('banned', 'deleted') then
    delete from private.banned_identities where email_hash = private.email_hash(em);
  end if;
  return new;
end $$;
create trigger profiles_track_ban after update of status on public.profiles
  for each row when (old.status is distinct from new.status) execute function private.track_ban();

-- Backfill anyone already banned.
insert into private.banned_identities (email_hash, reason)
select private.email_hash(u.email), p.status_reason from public.profiles p join auth.users u on u.id = p.id
where p.status = 'banned' and u.email is not null
on conflict do nothing;

-- New accounts: under-age blocks (as before) and banned emails start blocked.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  under_age boolean;
  banned boolean;
begin
  under_age := new.email is not null and exists (
    select 1 from public.age_gate_blocks where email_hash = encode(extensions.digest(lower(new.email), 'sha256'), 'hex')
  );
  banned := new.email is not null and exists (
    select 1 from private.banned_identities where email_hash = private.email_hash(new.email)
  );

  insert into public.profiles (id, status, status_reason)
  values (new.id,
          case when banned then 'banned'::public.profile_status
               when under_age then 'suspended'::public.profile_status
               else 'onboarding'::public.profile_status end,
          case when banned then 'ban_evasion' when under_age then 'age_gate' else null end);
  insert into public.profile_private (profile_id) values (new.id);
  insert into public.preferences (profile_id) values (new.id);
  insert into public.privacy_settings (profile_id) values (new.id);
  insert into public.affection_profiles (profile_id) values (new.id);
  insert into public.lifestyle (profile_id) values (new.id);
  return new;
end $$;

-- Banned members may still ask for their data to be erased (privacy law); only the email hash above is kept.
create or replace function public.request_account_deletion()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  st public.profile_status;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select status into st from public.profiles where id = me for update;
  if st is null or st = 'deleted' then
    raise exception 'not_allowed' using errcode = 'check_violation';
  end if;
  update public.profiles set status = 'deleted', status_reason = 'user_request' where id = me;
  update public.profile_private set deletion_requested_at = now(), status_before_deletion = st where profile_id = me;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Contact form: flood control in the database + staff inbox
-- -----------------------------------------------------------------------------
create index if not exists contact_messages_email_idx on public.contact_messages (lower(email), created_at desc);
create index if not exists contact_messages_status_idx on public.contact_messages (status, created_at desc);

create or replace function private.contact_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.contact_messages c where lower(c.email) = lower(new.email) and c.created_at > now() - interval '1 hour') >= 3
     or (select count(*) from public.contact_messages c where c.created_at > now() - interval '10 minutes') >= 60 then
    raise exception 'rate_limited' using errcode = 'check_violation';
  end if;
  new.status := 'new';
  new.user_id := auth.uid();
  return new;
end $$;
create trigger contact_messages_guard before insert on public.contact_messages
  for each row execute function private.contact_guard();

create or replace function public.staff_contact_messages(p_status text default 'new', p_limit integer default 100)
returns table (id uuid, name text, email text, topic text, message text, status text, user_id uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_staff_role('support') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select c.id, c.name, c.email, c.topic, c.message, c.status, c.user_id, c.created_at
    from public.contact_messages c
    where p_status is null or c.status = p_status
    order by case when c.topic = 'safety' then 0 else 1 end, c.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

create or replace function public.staff_set_contact_status(p_id uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.has_staff_role('support') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status not in ('new', 'open', 'closed') then
    raise exception 'invalid_status' using errcode = 'check_violation';
  end if;
  update public.contact_messages set status = p_status where id = p_id;
  perform public.write_audit_log('contact.status', 'contact_message', p_id::text, null, jsonb_build_object('status', p_status));
end $$;

-- -----------------------------------------------------------------------------
-- 5. "Did you meet?" after a confirmed date
-- -----------------------------------------------------------------------------
create type public.date_outcome as enum ('met', 'no_show', 'rescheduled', 'cancelled');
create type public.date_rating as enum ('great', 'good', 'not_for_me');

create table public.date_feedback (
  plan_id    uuid not null references public.date_plans (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  outcome    public.date_outcome not null,
  rating     public.date_rating,
  felt_safe  boolean,
  created_at timestamptz not null default now(),
  primary key (plan_id, profile_id),
  check (outcome = 'met' or (rating is null and felt_safe is null))
);
create index date_feedback_profile_idx on public.date_feedback (profile_id);
alter table public.date_feedback enable row level security;
revoke all on public.date_feedback from anon, authenticated;
grant select on public.date_feedback to authenticated;
-- You only ever see your own answer; the other person's stays private.
create policy date_feedback_own on public.date_feedback for select to authenticated using (profile_id = (select auth.uid()));

create or replace function public.submit_date_feedback(p_plan_id uuid, p_outcome public.date_outcome, p_rating public.date_rating, p_felt_safe boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  p public.date_plans;
  m public.matches;
begin
  select * into p from public.date_plans where id = p_plan_id;
  select * into m from public.matches where id = p.match_id;
  if p.id is null or auth.uid() not in (m.user_a, m.user_b) then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;
  if p.status <> 'confirmed' or p.starts_at > now() - interval '1 hour' or p.starts_at < now() - interval '30 days' then
    raise exception 'feedback_not_open' using errcode = 'check_violation';
  end if;
  insert into public.date_feedback (plan_id, profile_id, outcome, rating, felt_safe)
  values (p.id, auth.uid(), p_outcome,
          case when p_outcome = 'met' then p_rating end,
          case when p_outcome = 'met' then p_felt_safe end)
  on conflict (plan_id, profile_id) do update
    set outcome = excluded.outcome, rating = excluded.rating, felt_safe = excluded.felt_safe, created_at = now();
end $$;

-- -----------------------------------------------------------------------------
-- 4. Staff: member search, member detail, watchlist
-- -----------------------------------------------------------------------------
-- Automatic signals worth a human look. Nothing happens automatically: staff decide.
create or replace function private.risk_signals(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(s) filter (where s is not null), '[]'::jsonb) from (
    select case when n > 0 then jsonb_build_object('code', 'open_reports', 'weight', 3 * n, 'count', n) end as s
      from (select count(*)::int n from public.reports r where r.reported_id = p_uid and r.status = 'open') a
    union all
    select case when n >= 3 then jsonb_build_object('code', 'blocked_by_many', 'weight', 2, 'count', n) end
      from (select count(*)::int n from public.blocks b where b.blocked_id = p_uid and b.created_at > now() - interval '30 days') a
    union all
    select case when n >= 3 then jsonb_build_object('code', 'contact_or_money_pattern', 'weight', 3, 'count', n) end
      from (select count(distinct x.match_id)::int n from public.messages x
            where x.sender_id = p_uid and x.created_at > now() - interval '7 days' and x.unsent_at is null
              and x.body ~* '(\+?\d[\s-]?){10,13}|whats\s?app|telegram|@(okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|apl|upi)\M|\m(gpay|phonepe|paytm|crypto|bitcoin|usdt|gift\s+card|invest(ment)?)\M') a
    union all
    select case when n >= 2 then jsonb_build_object('code', 'no_show_reports', 'weight', 2, 'count', n) end
      from (select count(*)::int n from public.date_feedback f join public.date_plans dp on dp.id = f.plan_id
            join public.matches m on m.id = dp.match_id
            where f.profile_id <> p_uid and p_uid in (m.user_a, m.user_b) and f.outcome = 'no_show') a
    union all
    select case when n >= 1 then jsonb_build_object('code', 'felt_unsafe_after_date', 'weight', 4, 'count', n) end
      from (select count(*)::int n from public.date_feedback f join public.date_plans dp on dp.id = f.plan_id
            join public.matches m on m.id = dp.match_id
            where f.profile_id <> p_uid and p_uid in (m.user_a, m.user_b) and f.felt_safe = false) a
    union all
    select case when n >= 80 then jsonb_build_object('code', 'like_flood_24h', 'weight', 1, 'count', n) end
      from (select count(*)::int n from public.likes l where l.from_id = p_uid and l.created_at > now() - interval '1 day') a
    union all
    select case when n >= 40 and age < interval '3 days' then jsonb_build_object('code', 'new_account_high_activity', 'weight', 1, 'count', n) end
      from (select count(*)::int n, (now() - (select created_at from public.profiles where id = p_uid)) age
            from public.likes l where l.from_id = p_uid) a
  ) t
$$;

create or replace function public.staff_search_members(p_query text, p_limit integer default 50)
returns table (id uuid, display_name text, email text, status public.profile_status, status_reason text, created_at timestamptz,
               last_active_at timestamptz, verified boolean, approved_photos integer, open_reports integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := btrim(coalesce(p_query, ''));
begin
  if not private.has_staff_role('moderator') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(q) < 2 then
    raise exception 'query_too_short' using errcode = 'check_violation';
  end if;
  perform public.write_audit_log('members.search', 'profile', null, null, jsonb_build_object('query', left(q, 80)));
  return query
    select p.id, p.display_name, u.email::text, p.status, p.status_reason, p.created_at, p.last_active_at, p.verified_at is not null,
      (select count(*)::int from public.photos ph where ph.profile_id = p.id and ph.moderation_status = 'approved'),
      (select count(*)::int from public.reports r where r.reported_id = p.id and r.status = 'open')
    from public.profiles p left join auth.users u on u.id = p.id
    where p.id::text = q or u.email ilike '%' || q || '%' or p.display_name ilike '%' || q || '%'
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

create or replace function public.staff_member_detail(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not private.has_staff_role('moderator') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'id', p.id, 'name', p.display_name, 'email', u.email, 'status', p.status, 'status_reason', p.status_reason,
    'created_at', p.created_at, 'last_active_at', p.last_active_at, 'verified', p.verified_at is not null,
    'country_code', p.country_code, 'city', p.city, 'intention', p.intention,
    'email_confirmed', u.email_confirmed_at is not null,
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.storage_path, 'status', ph.moderation_status) order by ph.position), '[]')
               from public.photos ph where ph.profile_id = p.id),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'status', r.status, 'created_at', r.created_at) order by r.created_at desc), '[]')
                from public.reports r where r.reported_id = p.id),
    'reports_made', (select count(*) from public.reports r where r.reporter_id = p.id),
    'blocked_by', (select count(*) from public.blocks b where b.blocked_id = p.id),
    'matches', (select count(*) from public.matches m where p.id in (m.user_a, m.user_b)),
    'messages_7d', (select count(*) from public.messages x where x.sender_id = p.id and x.created_at > now() - interval '7 days'),
    'likes_24h', (select count(*) from public.likes l where l.from_id = p.id and l.created_at > now() - interval '1 day'),
    'signals', private.risk_signals(p.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('action', a.action, 'after', a.after, 'created_at', a.created_at) order by a.created_at desc), '[]')
                from (select * from public.audit_logs a where a.target_type = 'profile' and a.target_id = p.id::text order by a.created_at desc limit 20) a)
  ) into result
  from public.profiles p left join auth.users u on u.id = p.id
  where p.id = p_id;
  if result is null then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;
  perform public.write_audit_log('member.view', 'profile', p_id::text);
  return result;
end $$;

-- Active members with at least one signal, highest risk first.
create or replace function public.staff_watchlist(p_limit integer default 50)
returns table (id uuid, display_name text, status public.profile_status, created_at timestamptz, score integer, signals jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_staff_role('moderator') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    with candidates as (
      -- Only people with any recent activity that could trip a signal (keeps this cheap).
      select r.reported_id as pid from public.reports r where r.status = 'open'
      union select b.blocked_id from public.blocks b where b.created_at > now() - interval '30 days'
      union select x.sender_id from public.messages x where x.created_at > now() - interval '7 days'
      union select l.from_id from public.likes l where l.created_at > now() - interval '1 day'
      union select case when f.profile_id = m.user_a then m.user_b else m.user_a end
            from public.date_feedback f join public.date_plans dp on dp.id = f.plan_id join public.matches m on m.id = dp.match_id
            where f.outcome = 'no_show' or f.felt_safe = false
    ),
    scored as (
      select p.id, p.display_name, p.status, p.created_at, private.risk_signals(p.id) as sig
      from candidates c join public.profiles p on p.id = c.pid
      where p.status in ('active', 'paused', 'onboarding')
    )
    select s.id, s.display_name, s.status, s.created_at,
      (select coalesce(sum((e ->> 'weight')::int), 0)::int from jsonb_array_elements(s.sig) e), s.sig
    from scored s
    where jsonb_array_length(s.sig) > 0
    order by 5 desc, s.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- -----------------------------------------------------------------------------
-- 6. Notifications: new likes (batched), dates, profile live, photo not approved
-- -----------------------------------------------------------------------------
-- New likes: at most one pending digest per person; sent an hour after the first new like.
create or replace function private.queue_like_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.likes back where back.from_id = new.to_id and back.to_id = new.from_id) then
    insert into public.notification_outbox (profile_id, kind, ref_id, send_after, channel)
    values (new.to_id, 'likes', new.to_id, now() + interval '1 hour', 'push'),
           (new.to_id, 'likes', new.to_id, now() + interval '3 hours', 'email')
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger likes_queue_notification after insert on public.likes
  for each row execute function private.queue_like_notification();

-- Dates: tell the other person about a proposal; tell the proposer when it's confirmed.
create or replace function private.queue_date_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  other uuid;
begin
  select * into m from public.matches where id = new.match_id;
  if tg_op = 'INSERT' and new.status = 'proposed' then
    other := case when m.user_a = new.proposed_by then m.user_b else m.user_a end;
    insert into public.notification_outbox (profile_id, kind, ref_id, send_after, channel)
    values (other, 'date_proposed', new.match_id, now() + interval '1 minute', 'push'),
           (other, 'date_proposed', new.match_id, now() + interval '15 minutes', 'email')
    on conflict do nothing;
  elsif tg_op = 'UPDATE' and new.status = 'confirmed' and old.status = 'proposed' then
    insert into public.notification_outbox (profile_id, kind, ref_id, send_after, channel)
    values (new.proposed_by, 'date_confirmed', new.match_id, now(), 'push'),
           (new.proposed_by, 'date_confirmed', new.match_id, now() + interval '5 minutes', 'email')
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger date_plans_queue_notification after insert or update of status on public.date_plans
  for each row execute function private.queue_date_notification();

-- Photo review outcomes: your first approved photo makes you visible; a rejection needs your attention.
create or replace function private.queue_photo_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.moderation_status = 'approved' and old.moderation_status <> 'approved'
     and (select count(*) from public.photos ph where ph.profile_id = new.profile_id and ph.moderation_status = 'approved') = 1 then
    insert into public.notification_outbox (profile_id, kind, ref_id, send_after, channel)
    values (new.profile_id, 'profile_live', new.id, now(), 'push'), (new.profile_id, 'profile_live', new.id, now(), 'email')
    on conflict do nothing;
  elsif new.moderation_status = 'rejected' and old.moderation_status <> 'rejected' then
    insert into public.notification_outbox (profile_id, kind, ref_id, send_after, channel)
    values (new.profile_id, 'photo_rejected', new.id, now() + interval '2 minutes', 'push'),
           (new.profile_id, 'photo_rejected', new.id, now() + interval '2 minutes', 'email')
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger photos_queue_notification after update of moderation_status on public.photos
  for each row execute function private.queue_photo_notification();

-- Likes still waiting for an answer (what the digest counts).
create or replace function private.pending_likes_count(p_uid uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.likes l
  join public.profiles p on p.id = l.from_id and p.status = 'active'
  where l.to_id = p_uid
    and not private.is_blocked_between(p_uid, l.from_id)
    and not exists (select 1 from public.likes back where back.from_id = p_uid and back.to_id = l.from_id)
    and not exists (select 1 from public.passes x where x.from_id = p_uid and x.to_id = l.from_id)
$$;

drop function public.claim_notifications(integer);
create function public.claim_notifications(p_limit integer default 50)
returns table (
  id bigint, kind public.notification_kind, channel public.notification_channel, profile_id uuid, email text,
  recipient_name text, other_name text, ref_id uuid, last_contact_at timestamptz, timezone text
)
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.notification_outbox set claimed_at = null
  where sent_at is null and claimed_at < now() - interval '15 minutes' and attempts < 5;

  return query
  with due as (
    select o.* from public.notification_outbox o
    where o.sent_at is null and o.claimed_at is null and o.send_after <= now() and o.attempts < 5
    order by o.send_after
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    for update skip locked
  ),
  judged as (
    select d.id,
      case
        when p.status not in ('active', 'paused') and d.kind not in ('photo_rejected', 'fraud_ban') then 'account_inactive'
        when p.status in ('banned', 'deleted') then 'account_inactive'
        when d.channel = 'email' and u.email is null then 'no_email'
        when d.channel = 'push' and not exists (select 1 from public.push_subscriptions ps where ps.profile_id = d.profile_id) then 'no_device'
        -- Preferences: likes follow "matches", dates follow "messages"; review outcomes are service notices.
        when d.channel = 'email' and d.kind in ('match', 'likes') and not coalesce(ns.email_matches, true) then 'opted_out'
        when d.channel = 'email' and d.kind in ('message', 'date_proposed', 'date_confirmed') and not coalesce(ns.email_messages, true) then 'opted_out'
        when d.channel = 'push' and d.kind in ('match', 'likes') and not coalesce(ns.push_matches, true) then 'opted_out'
        when d.channel = 'push' and d.kind in ('message', 'date_proposed', 'date_confirmed') and not coalesce(ns.push_messages, true) then 'opted_out'
        when d.kind in ('match', 'message', 'date_proposed', 'date_confirmed')
             and not exists (select 1 from public.matches m where m.id = d.ref_id and m.ended_at is null) then 'match_ended'
        when d.kind in ('message', 'date_proposed', 'date_confirmed') and exists (
          select 1 from public.conversation_settings cs where cs.match_id = d.ref_id and cs.profile_id = d.profile_id and cs.muted_until > now()
        ) then 'muted'
        when d.kind = 'message' and not exists (
          select 1 from public.messages x
          where x.match_id = d.ref_id and x.sender_id <> d.profile_id
            and x.created_at > coalesce((select r.last_read_at from public.match_reads r where r.match_id = d.ref_id and r.profile_id = d.profile_id), '-infinity')
        ) then 'already_read'
        when d.channel = 'email' and d.kind in ('message', 'likes', 'date_proposed') and p.last_active_at > now() - interval '10 minutes' then 'recently_active'
        when d.kind = 'message' and exists (
          select 1 from public.notification_outbox o2
          where o2.profile_id = d.profile_id and o2.kind = 'message' and o2.ref_id = d.ref_id and o2.channel = d.channel
            and o2.skipped is null
            and o2.sent_at > now() - case when d.channel = 'email' then interval '1 hour' else interval '10 minutes' end
        ) then 'cooldown'
        when d.kind = 'likes' and exists (
          select 1 from public.notification_outbox o2
          where o2.profile_id = d.profile_id and o2.kind = 'likes' and o2.channel = d.channel
            and o2.skipped is null and o2.sent_at > now() - interval '20 hours'
        ) then 'cooldown'
        when d.kind = 'likes' and private.pending_likes_count(d.profile_id) = 0 then 'nothing_new'
        when d.kind = 'date_proposed' and not exists (select 1 from public.date_plans dp where dp.match_id = d.ref_id and dp.status = 'proposed') then 'plan_changed'
        when d.kind = 'date_confirmed' and not exists (select 1 from public.date_plans dp where dp.match_id = d.ref_id and dp.status = 'confirmed') then 'plan_changed'
        when d.kind = 'profile_live' and not exists (select 1 from public.photos ph where ph.id = d.ref_id and ph.moderation_status = 'approved') then 'photo_changed'
        when d.kind = 'photo_rejected' and not exists (select 1 from public.photos ph where ph.id = d.ref_id and ph.moderation_status = 'rejected') then 'photo_changed'
        when d.kind = 'fraud_ban' and not exists (select 1 from public.safety_notices s where s.id = d.ref_id) then 'notice_gone'
        else null
      end as skip
    from due d
    join public.profiles p on p.id = d.profile_id
    left join auth.users u on u.id = d.profile_id
    left join public.notification_settings ns on ns.profile_id = d.profile_id
  ),
  closed as (
    update public.notification_outbox o set sent_at = now(), skipped = j.skip
    from judged j where o.id = j.id and j.skip is not null
    returning o.id
  ),
  claimed as (
    update public.notification_outbox o set claimed_at = now(), attempts = o.attempts + 1
    from judged j where o.id = j.id and j.skip is null
    returning o.*
  )
  select c.id, c.kind, c.channel, c.profile_id, u.email::text, p.display_name::text,
    case
      when c.kind in ('match', 'message', 'date_proposed', 'date_confirmed') then (
        select op.display_name from public.matches m
        join public.profiles op on op.id = case when m.user_a = c.profile_id then m.user_b else m.user_a end
        where m.id = c.ref_id)
      when c.kind = 'fraud_ban' then (select s.subject_name from public.safety_notices s where s.id = c.ref_id)
      -- For the likes digest, "other_name" carries how many are waiting.
      when c.kind = 'likes' then private.pending_likes_count(c.profile_id)::text
    end::text,
    c.ref_id,
    case when c.kind = 'fraud_ban' then (select s.last_contact_at from public.safety_notices s where s.id = c.ref_id) end,
    (select pp.timezone from public.profile_private pp where pp.profile_id = c.profile_id)
  from claimed c
  join public.profiles p on p.id = c.profile_id
  left join auth.users u on u.id = c.profile_id;
end $$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.claim_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_notifications(integer) to service_role;
revoke all on function public.staff_contact_messages(text, integer), public.staff_set_contact_status(uuid, text),
  public.staff_search_members(text, integer), public.staff_member_detail(uuid), public.staff_watchlist(integer),
  public.submit_date_feedback(uuid, public.date_outcome, public.date_rating, boolean) from public, anon;
grant execute on function public.staff_contact_messages(text, integer), public.staff_set_contact_status(uuid, text),
  public.staff_search_members(text, integer), public.staff_member_detail(uuid), public.staff_watchlist(integer),
  public.submit_date_feedback(uuid, public.date_outcome, public.date_rating, boolean) to authenticated;
revoke all on function private.risk_signals(uuid), private.pending_likes_count(uuid), private.email_hash(text),
  private.track_ban(), private.contact_guard(), private.queue_like_notification(), private.queue_date_notification(),
  private.queue_photo_notification() from public, anon, authenticated;
