-- Trust fixes from the 10 Dec 2026 pre-launch audit.
--  1. Appeals: suspended or banned members can appeal from the account-status page (topic 'appeal').
--  2. Blocked-people list: members can see who they blocked (and unblock through the existing delete policy).
--  3. Report de-duplication: a second report about the same person within 7 days adds to the open one.
--  4. Photo queue shows each photo's position, so reviewers can hold the main photo to "clearly shows your face".

-- 1. Appeals -------------------------------------------------------------------------------------------
alter table public.contact_messages drop constraint contact_messages_topic_check;
alter table public.contact_messages add constraint contact_messages_topic_check
  check (topic in ('general', 'safety', 'billing', 'press', 'privacy', 'appeal'));

create or replace function public.submit_appeal(p_message text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  p public.profiles;
  mail text;
  clean text;
  new_id uuid;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into p from public.profiles where id = me;
  if p.id is null or p.status not in ('suspended', 'banned') then
    raise exception 'not_restricted' using errcode = 'check_violation';
  end if;
  clean := nullif(btrim(regexp_replace(coalesce(p_message, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g')), '');
  if clean is null or char_length(clean) < 10 then
    raise exception 'too_short' using errcode = 'check_violation';
  end if;
  if char_length(clean) > 2000 then
    raise exception 'too_long' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.contact_messages c where c.user_id = me and c.topic = 'appeal' and c.status <> 'closed') then
    raise exception 'already_open' using errcode = 'check_violation';
  end if;
  select u.email into mail from auth.users u where u.id = me;
  insert into public.contact_messages (name, email, topic, message)
  values (left(coalesce(nullif(btrim(p.display_name), ''), 'Member'), 80), mail, 'appeal', clean)
  returning id into new_id;  -- contact_guard sets user_id and status
  return new_id;
end $$;
revoke all on function public.submit_appeal(text) from public, anon;
grant execute on function public.submit_appeal(text) to authenticated;

-- The member's own open appeal, if any (to show "we've got your appeal").
create or replace function public.my_open_appeal()
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(c.created_at) from public.contact_messages c
  where c.user_id = auth.uid() and c.topic = 'appeal' and c.status <> 'closed'
$$;
revoke all on function public.my_open_appeal() from public, anon;
grant execute on function public.my_open_appeal() to authenticated;

-- Safety messages and appeals first in the staff inbox.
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
    order by case c.topic when 'safety' then 0 when 'appeal' then 1 else 2 end, c.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- 2. Blocked-people list -------------------------------------------------------------------------------
create or replace function public.my_blocks()
returns table (profile_id uuid, display_name text, blocked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.blocked_id,
         case when p.status in ('active', 'paused', 'suspended', 'onboarding') then p.display_name end,
         b.created_at
  from public.blocks b
  left join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc
  limit 500
$$;
revoke all on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- 3. Report de-duplication -----------------------------------------------------------------------------
create or replace function public.create_report(
  p_reported uuid,
  p_reason public.report_reason,
  p_details text default null,
  p_match_id uuid default null,
  p_message_id uuid default null,
  p_block boolean default false
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  clean text;
  new_id uuid;
  urgent boolean := p_reason in ('underage', 'offline_safety');
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_reported is null or p_reported = me or p_reason is null then
    raise exception 'invalid_report' using errcode = 'check_violation';
  end if;

  -- You can only report someone you've actually come across: visible to you, matched (now or before),
  -- liked you, or already blocked by you. Stops reports against arbitrary ids.
  if not (
    private.can_view_profile(p_reported)
    or exists (select 1 from public.matches m where m.user_a = least(me, p_reported) and m.user_b = greatest(me, p_reported))
    or exists (select 1 from public.likes l where l.from_id = p_reported and l.to_id = me)
    or exists (select 1 from public.blocks b where b.blocker_id = me and b.blocked_id = p_reported)
  ) then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;

  if p_match_id is not null and not exists (
    select 1 from public.matches m where m.id = p_match_id and m.user_a = least(me, p_reported) and m.user_b = greatest(me, p_reported)
  ) then
    raise exception 'invalid_report' using errcode = 'check_violation';
  end if;
  if p_message_id is not null and not exists (
    select 1 from public.messages x join public.matches m on m.id = x.match_id
    where x.id = p_message_id and x.sender_id = p_reported and m.user_a = least(me, p_reported) and m.user_b = greatest(me, p_reported)
  ) then
    raise exception 'invalid_report' using errcode = 'check_violation';
  end if;

  clean := nullif(btrim(regexp_replace(coalesce(p_details, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g')), '');
  if clean is not null and char_length(clean) > 1000 then
    raise exception 'details_too_long' using errcode = 'check_violation';
  end if;
  if p_reason = 'other' and clean is null then
    raise exception 'details_required' using errcode = 'check_violation';
  end if;

  -- Already reported this person in the last week and it's still open: add to that report instead.
  select r.id into new_id from public.reports r
  where r.reporter_id = me and r.reported_id = p_reported and r.status = 'open' and r.created_at > now() - interval '7 days'
  order by r.created_at desc limit 1;

  if new_id is not null then
    update public.reports r set
      details = left(concat_ws(E'\n\n', r.details,
                  case when p_reason <> r.reason then 'Also reported for: ' || p_reason::text end,
                  clean), 1000),
      match_id = coalesce(r.match_id, p_match_id),
      message_id = coalesce(r.message_id, p_message_id),
      priority = case when urgent then 'urgent'::public.report_priority else r.priority end
    where r.id = new_id;
  else
    if (select count(*) from public.reports where reporter_id = me and created_at > now() - interval '1 day') >= 10 then
      raise exception 'rate_limited' using errcode = 'check_violation';
    end if;
    insert into public.reports (reporter_id, reported_id, match_id, message_id, reason, details, priority)
    values (me, p_reported, p_match_id, p_message_id, p_reason, clean,
            case when urgent then 'urgent'::public.report_priority else 'normal'::public.report_priority end)
    returning id into new_id;
  end if;

  if p_block then
    insert into public.blocks (blocker_id, blocked_id) values (me, p_reported) on conflict do nothing;
  end if;
  return new_id;
end $$;

-- 4. Photo queue with position -------------------------------------------------------------------------
drop function public.staff_pending_photos(integer);
create function public.staff_pending_photos(p_limit integer default 60)
returns table (photo_id uuid, profile_id uuid, storage_path text, display_name text,
               profile_status public.profile_status, uploaded_at timestamptz, photo_position smallint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_moderator();
  return query
    select ph.id, ph.profile_id, ph.storage_path, p.display_name, p.status, ph.created_at, ph.position::smallint
    from public.photos ph join public.profiles p on p.id = ph.profile_id
    where ph.moderation_status = 'pending'
    order by ph.created_at
    limit least(greatest(coalesce(p_limit, 60), 1), 200);
end $$;
revoke all on function public.staff_pending_photos(integer) from public, anon;
grant execute on function public.staff_pending_photos(integer) to authenticated;
