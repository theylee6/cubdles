-- Date plans, Share my date, Comfort check (migration dates_comfort).
\set ON_ERROR_STOP on
\set QUIET on

select tests.member('75000000-0000-0000-0000-000000000001', 'Diya',   'woman', '{man}',   '1996-01-01', 18.52, 73.85);
select tests.member('75000000-0000-0000-0000-000000000002', 'Arjun',  'man',   '{woman}', '1995-01-01', 18.52, 73.85);
select tests.member('75000000-0000-0000-0000-000000000003', 'Vihaan', 'man',   '{woman}', '1994-01-01', 18.52, 73.85);
insert into public.matches (id, user_a, user_b) values
  ('7e000000-0000-0000-0000-000000000001', '75000000-0000-0000-0000-000000000001', '75000000-0000-0000-0000-000000000002');

set role authenticated;
select tests.as_user('75000000-0000-0000-0000-000000000001');

-- ---------- proposing ----------
select tests.throws($$select public.propose_date('7e000000-0000-0000-0000-000000000001', 'Café', null, now() - interval '1 hour', null)$$, 'dates must be in the future');
select tests.throws($$select public.propose_date('7e000000-0000-0000-0000-000000000001', 'Café', null, now() + interval '90 days', null)$$, 'and within 60 days');
select tests.throws($$select public.propose_date('7e000000-0000-0000-0000-000000000001', ' ', null, now() + interval '2 days', null)$$, 'a place is required');
select tests.ok((public.propose_date('7e000000-0000-0000-0000-000000000001', 'Blue Tokai, Koregaon Park', 'Lane 7', now() + interval '2 days', 'Coffee and a walk?')).status = 'proposed',
  'a member can propose a date');
select tests.ok((select count(*) = 1 from public.date_plans where status = 'proposed'), 'one live proposal');
select tests.throws($$select public.respond_to_date((select id from public.date_plans where status = 'proposed'), true)$$, 'you cannot accept your own proposal');
select public.propose_date('7e000000-0000-0000-0000-000000000001', 'Vohuman Café', null, now() + interval '3 days', null);
select tests.ok((select count(*) = 1 from public.date_plans where status = 'proposed') and (select count(*) = 1 from public.date_plans where status = 'cancelled'),
  'proposing again replaces your earlier proposal');

select tests.as_user('75000000-0000-0000-0000-000000000003');
select tests.ok((select count(*) = 0 from public.date_plans), 'outsiders cannot see date plans');
select tests.throws($$select public.propose_date('7e000000-0000-0000-0000-000000000001', 'Café', null, now() + interval '2 days', null)$$, 'or propose in someone else''s chat');

-- ---------- confirming ----------
select tests.as_user('75000000-0000-0000-0000-000000000002');
select tests.ok((public.respond_to_date((select id from public.date_plans where status = 'proposed'), true)).status = 'confirmed', 'the other person can confirm');
select tests.throws($$select public.respond_to_date((select id from public.date_plans where status = 'confirmed'), false)$$, 'a confirmed date can''t be answered again');
select tests.throws($$select public.propose_date('7e000000-0000-0000-0000-000000000001', 'Elsewhere', null, now() + interval '4 days', null)$$,
  'a confirmed date must be cancelled before planning another');
select tests.throws($$update public.date_plans set place_name = 'hacked'$$, 'plans cannot be edited directly');

-- ---------- share my date ----------
select tests.as_user('75000000-0000-0000-0000-000000000001');
select public.create_date_share((select id from public.date_plans where status = 'confirmed')) as tok \gset
select tests.ok(char_length(:'tok') >= 32, 'a share link token is created');
select tests.ok(public.create_date_share((select id from public.date_plans where status = 'confirmed')) = :'tok', 'asking again reuses the same link');
select tests.throws($$select public.shared_date('x')$$, 'members cannot read shared dates through the API');
reset role;
select tests.ok((public.shared_date(:'tok') ->> 'match_name') = 'Arjun' and (public.shared_date(:'tok') ->> 'place_name') = 'Vohuman Café',
  'the friend''s page shows who and where');
select tests.ok(public.shared_date('not-a-real-token-not-a-real-token') is null, 'unknown links show nothing');
set role authenticated;
select tests.as_user('75000000-0000-0000-0000-000000000002');
select public.revoke_date_share(:'tok');
reset role;
select tests.ok(public.shared_date(:'tok') is not null, 'only the person who shared can turn the link off');
set role authenticated;
select tests.as_user('75000000-0000-0000-0000-000000000001');
select public.revoke_date_share(:'tok');
reset role;
select tests.ok(public.shared_date(:'tok') is null, 'a turned-off link stops working');
set role authenticated;
select tests.as_user('75000000-0000-0000-0000-000000000002');
select tests.ok((public.cancel_date((select id from public.date_plans where status = 'confirmed'))).status = 'cancelled', 'either person can call off a date');

-- ---------- comfort check ----------
select tests.as_user('75000000-0000-0000-0000-000000000001');
select tests.throws($$select public.save_comfort_check('7e000000-0000-0000-0000-000000000001', array['something_else'])$$, 'only the listed options can be picked');
select public.save_comfort_check('7e000000-0000-0000-0000-000000000001', array['hug_hello', 'hold_hands', 'cuddle_sofa', 'kiss']);
select tests.ok((public.comfort_check('7e000000-0000-0000-0000-000000000001') -> 'mutual') = 'null'::jsonb, 'nothing is revealed until both have answered');
select tests.ok(not (public.comfort_check('7e000000-0000-0000-0000-000000000001') ->> 'other_answered')::boolean, 'and you see that they haven''t answered yet');
select tests.throws($$select * from public.comfort_answers$$, 'answers cannot be read directly');
select tests.as_user('75000000-0000-0000-0000-000000000002');
select tests.ok((public.comfort_check('7e000000-0000-0000-0000-000000000001') ->> 'other_answered')::boolean
  and (public.comfort_check('7e000000-0000-0000-0000-000000000001') -> 'mine') = 'null'::jsonb, 'the other person only learns that you answered');
select tests.ok((public.save_comfort_check('7e000000-0000-0000-0000-000000000001', array['hug_hello', 'cuddle_sofa', 'spooning']) -> 'mutual')
  = '["cuddle_sofa", "hug_hello"]'::jsonb, 'once both answer, only the overlap is shown');
select tests.as_user('75000000-0000-0000-0000-000000000003');
select tests.ok(public.comfort_check('7e000000-0000-0000-0000-000000000001') is null, 'outsiders see nothing');
select tests.throws($$select public.save_comfort_check('7e000000-0000-0000-0000-000000000001', array['hug_hello'])$$, 'and cannot answer');
reset role;
