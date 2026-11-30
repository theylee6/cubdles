-- Plan a date inside the chat (both confirm), share it privately with a trusted friend, and the
-- Comfort check: each person privately picks the kinds of closeness they're happy with; Cubdles
-- only ever shows what you BOTH picked.

-- -----------------------------------------------------------------------------
-- Date plans
-- -----------------------------------------------------------------------------
create type public.date_plan_status as enum ('proposed', 'confirmed', 'declined', 'cancelled');

create table public.date_plans (
  id            uuid primary key default gen_random_uuid(),
  match_id      uuid not null references public.matches (id) on delete cascade,
  proposed_by   uuid not null references public.profiles (id) on delete cascade,
  place_name    text not null check (char_length(place_name) between 2 and 120),
  place_address text check (place_address is null or char_length(place_address) <= 200),
  starts_at     timestamptz not null,
  note          text check (note is null or char_length(note) <= 300),
  status        public.date_plan_status not null default 'proposed',
  responded_by  uuid references public.profiles (id) on delete set null,
  responded_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- At most one live plan per conversation.
create unique index date_plans_one_live_idx on public.date_plans (match_id) where status in ('proposed', 'confirmed');
create index date_plans_match_idx on public.date_plans (match_id, created_at desc);
create index date_plans_proposed_by_idx on public.date_plans (proposed_by);
create index date_plans_responded_by_idx on public.date_plans (responded_by);

alter table public.date_plans enable row level security;
revoke all on public.date_plans from anon, authenticated;
grant select on public.date_plans to authenticated;
create policy date_plans_select on public.date_plans for select to authenticated
  using ((select private.in_active_match(match_id)));

create or replace function private.clean_text(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(coalesce(p, ''), '[\x00-\x1F\x7F]', ' ', 'g')), '')
$$;

-- Propose (or re-propose) a date. Replaces your own pending proposal; a confirmed plan must be cancelled first.
create or replace function public.propose_date(p_match_id uuid, p_place_name text, p_place_address text, p_starts_at timestamptz, p_note text)
returns public.date_plans language plpgsql volatile security definer set search_path = '' as $$
declare
  live public.date_plans;
  result public.date_plans;
begin
  if not private.in_active_match(p_match_id) then
    raise exception 'conversation_closed' using errcode = 'check_violation';
  end if;
  if p_starts_at is null or p_starts_at < now() + interval '30 minutes' or p_starts_at > now() + interval '60 days' then
    raise exception 'invalid_date_time' using errcode = 'check_violation';
  end if;
  if char_length(coalesce(private.clean_text(p_place_name), '')) < 2 then
    raise exception 'invalid_place' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.date_plans where proposed_by = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'rate_limited' using errcode = 'check_violation';
  end if;

  select * into live from public.date_plans where match_id = p_match_id and status in ('proposed', 'confirmed') for update;
  if live.id is not null then
    if live.status = 'confirmed' then
      raise exception 'date_already_confirmed' using errcode = 'check_violation';
    end if;
    -- Proposing over their proposal counts as a counter-offer.
    update public.date_plans set status = case when live.proposed_by = auth.uid() then 'cancelled'::public.date_plan_status else 'declined'::public.date_plan_status end,
      responded_by = auth.uid(), responded_at = now(), updated_at = now() where id = live.id;
  end if;

  insert into public.date_plans (match_id, proposed_by, place_name, place_address, starts_at, note)
  values (p_match_id, auth.uid(), left(private.clean_text(p_place_name), 120), left(private.clean_text(p_place_address), 200), p_starts_at, left(private.clean_text(p_note), 300))
  returning * into result;
  return result;
end $$;

-- Accept or decline the other person's proposal.
create or replace function public.respond_to_date(p_plan_id uuid, p_accept boolean)
returns public.date_plans language plpgsql volatile security definer set search_path = '' as $$
declare
  p public.date_plans;
  result public.date_plans;
begin
  select * into p from public.date_plans where id = p_plan_id for update;
  if p.id is null or not private.in_active_match(p.match_id) then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;
  if p.proposed_by = auth.uid() then
    raise exception 'not_allowed' using errcode = 'check_violation';
  end if;
  if p.status <> 'proposed' then
    raise exception 'date_no_longer_open' using errcode = 'check_violation';
  end if;
  update public.date_plans
     set status = case when p_accept then 'confirmed'::public.date_plan_status else 'declined'::public.date_plan_status end,
         responded_by = auth.uid(), responded_at = now(), updated_at = now()
   where id = p.id returning * into result;
  return result;
end $$;

-- Either person can call off a proposed or confirmed date.
create or replace function public.cancel_date(p_plan_id uuid)
returns public.date_plans language plpgsql volatile security definer set search_path = '' as $$
declare
  p public.date_plans;
  result public.date_plans;
begin
  select * into p from public.date_plans where id = p_plan_id for update;
  if p.id is null or not private.in_active_match(p.match_id) then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;
  if p.status not in ('proposed', 'confirmed') then
    return p;
  end if;
  update public.date_plans set status = 'cancelled', responded_by = auth.uid(), responded_at = now(), updated_at = now()
   where id = p.id returning * into result;
  update public.date_shares set revoked_at = now() where plan_id = p.id and revoked_at is null;
  return result;
end $$;

-- -----------------------------------------------------------------------------
-- Share my date: a private link for a trusted friend (expires the day after the date).
-- -----------------------------------------------------------------------------
create table public.date_shares (
  token      text primary key check (token ~ '^[A-Za-z0-9_-]{32,64}$'),
  plan_id    uuid not null references public.date_plans (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index date_shares_plan_idx on public.date_shares (plan_id);
create index date_shares_created_by_idx on public.date_shares (created_by);
alter table public.date_shares enable row level security;
revoke all on public.date_shares from anon, authenticated;
grant select on public.date_shares to authenticated;
create policy date_shares_select on public.date_shares for select to authenticated using (created_by = (select auth.uid()));

create or replace function public.create_date_share(p_plan_id uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  p public.date_plans;
  tok text;
begin
  select * into p from public.date_plans where id = p_plan_id;
  if p.id is null or not private.in_active_match(p.match_id) then
    raise exception 'not_found' using errcode = 'check_violation';
  end if;
  if p.status <> 'confirmed' then
    raise exception 'date_not_confirmed' using errcode = 'check_violation';
  end if;
  -- Reuse your existing link for this plan.
  select s.token into tok from public.date_shares s where s.plan_id = p.id and s.created_by = auth.uid() and s.revoked_at is null;
  if tok is not null then
    return tok;
  end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  insert into public.date_shares (token, plan_id, created_by, expires_at) values (tok, p.id, auth.uid(), p.starts_at + interval '1 day');
  return tok;
end $$;

create or replace function public.revoke_date_share(p_token text)
returns void language sql volatile security definer set search_path = '' as $$
  update public.date_shares set revoked_at = now() where token = p_token and created_by = auth.uid() and revoked_at is null
$$;

-- What the friend sees. Server-only (the page renders it; the photo path is signed server-side).
create or replace function public.shared_date(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sharer_name', me.display_name,
    'match_name', other.display_name,
    'match_age', public.age_in_years(opp.birth_date),
    'match_city', other.city,
    'match_verified', other.verified_at is not null,
    'match_photo_path', (select ph.storage_path from public.photos ph where ph.profile_id = other.id and ph.moderation_status = 'approved' order by ph.position limit 1),
    'place_name', p.place_name,
    'place_address', p.place_address,
    'starts_at', p.starts_at,
    'status', p.status,
    'expires_at', s.expires_at
  )
  from public.date_shares s
  join public.date_plans p on p.id = s.plan_id
  join public.matches m on m.id = p.match_id
  join public.profiles me on me.id = s.created_by
  join public.profiles other on other.id = case when m.user_a = s.created_by then m.user_b else m.user_a end
  join public.profile_private opp on opp.profile_id = other.id
  where s.token = p_token and s.revoked_at is null and s.expires_at > now()
$$;

-- -----------------------------------------------------------------------------
-- Comfort check
-- -----------------------------------------------------------------------------
create table public.comfort_answers (
  match_id     uuid not null references public.matches (id) on delete cascade,
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  items        text[] not null default '{}',
  submitted_at timestamptz not null default now(),
  primary key (match_id, profile_id)
);
create index comfort_answers_profile_idx on public.comfort_answers (profile_id);
alter table public.comfort_answers enable row level security;
-- Nobody reads answers directly, not even your own row: only the functions below.
revoke all on public.comfort_answers from anon, authenticated;

create or replace function private.comfort_items()
returns text[] language sql immutable set search_path = '' as $$
  select array['hug_hello', 'hold_hands', 'arm_around', 'head_on_shoulder', 'cuddle_sofa', 'spooning',
               'hair_play', 'kiss_cheek', 'kiss', 'public_affection']
$$;

create or replace function public.save_comfort_check(p_match_id uuid, p_items text[])
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.in_active_match(p_match_id) then
    raise exception 'conversation_closed' using errcode = 'check_violation';
  end if;
  if p_items is null or not (p_items <@ private.comfort_items()) then
    raise exception 'invalid_items' using errcode = 'check_violation';
  end if;
  insert into public.comfort_answers (match_id, profile_id, items, submitted_at)
  values (p_match_id, auth.uid(), (select coalesce(array_agg(distinct i order by i), '{}') from unnest(p_items) i), now())
  on conflict (match_id, profile_id) do update set items = excluded.items, submitted_at = now();
  return public.comfort_check(p_match_id);
end $$;

-- Your own picks, whether they've answered, and the overlap only once both have.
create or replace function public.comfort_check(p_match_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with mine as (select items from public.comfort_answers where match_id = p_match_id and profile_id = auth.uid()),
  theirs as (select items from public.comfort_answers where match_id = p_match_id and profile_id <> auth.uid())
  select case when private.in_active_match(p_match_id) then jsonb_build_object(
    'mine', (select to_jsonb(items) from mine),
    'other_answered', exists (select 1 from theirs),
    'mutual', case when exists (select 1 from mine) and exists (select 1 from theirs)
                   then (select coalesce(jsonb_agg(i order by i), '[]') from unnest((select items from mine)) i where i = any ((select items from theirs)::text[]))
              end
  ) end
$$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.propose_date(uuid, text, text, timestamptz, text), public.respond_to_date(uuid, boolean),
  public.cancel_date(uuid), public.create_date_share(uuid), public.revoke_date_share(text),
  public.save_comfort_check(uuid, text[]), public.comfort_check(uuid) from public, anon;
grant execute on function public.propose_date(uuid, text, text, timestamptz, text), public.respond_to_date(uuid, boolean),
  public.cancel_date(uuid), public.create_date_share(uuid), public.revoke_date_share(text),
  public.save_comfort_check(uuid, text[]), public.comfort_check(uuid) to authenticated;
revoke all on function public.shared_date(text) from public, anon, authenticated;
grant execute on function public.shared_date(text) to service_role;
revoke all on function private.clean_text(text), private.comfort_items() from public, anon;
grant execute on function private.clean_text(text), private.comfort_items() to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.date_plans;
  end if;
end $$;
