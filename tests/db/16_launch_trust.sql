-- Free launch, ban evasion, contact flood control, staff tools, date feedback, new notifications.
\set ON_ERROR_STOP on
\set QUIET on

select tests.member('76000000-0000-0000-0000-000000000001', 'Ivana',    'woman', '{man}',   '1996-01-01', 12.97, 77.59);
select tests.member('76000000-0000-0000-0000-000000000002', 'Kunal',  'man',   '{woman}', '1995-01-01', 12.97, 77.59);
select tests.member('76000000-0000-0000-0000-000000000003', 'Nirav',   'man',   '{woman}', '1994-01-01', 12.97, 77.59);
select tests.member('76000000-0000-0000-0000-000000000004', 'Supriya', 'woman', '{man}',   '1990-01-01', 12.97, 77.59);
insert into public.staff_roles (user_id, role) values ('76000000-0000-0000-0000-000000000004', 'moderator'), ('76000000-0000-0000-0000-000000000004', 'support');

-- ---------- free launch ----------
set role authenticated;
select tests.as_user('76000000-0000-0000-0000-000000000001');
select tests.ok((select bool_and(v::boolean) from jsonb_each_text(public.my_features()) t(k, v) where k <> 'boosts'),
  'every built feature is free at launch (boosts are not built)');
select tests.ok((public.likes_received_summary() ->> 'can_see')::boolean, 'free members can see who liked them');
select tests.lives($$select public.set_incognito(true)$$, 'free members can go incognito');
select public.set_incognito(false);
reset role;
select tests.ok((select limit_value = 100 from public.entitlements e join public.plans p on p.id = e.plan_id where p.code = 'free' and e.feature_key = 'daily_likes'),
  'a generous daily like ceiling stays as spam protection');

-- ---------- ban evasion ----------
update public.profiles set status = 'banned', status_reason = 'scam' where id = '76000000-0000-0000-0000-000000000003';
select tests.ok(exists (select 1 from private.banned_identities where email_hash = private.email_hash('nirav@m.test')), 'a ban remembers a hash of the email');
select tests.ok(not exists (select 1 from private.banned_identities where reason is not null and reason like '%@%'), 'the email itself is never stored');
delete from auth.users where id = '76000000-0000-0000-0000-000000000003';
insert into auth.users (id, email) values ('76000000-0000-0000-0000-000000000033', 'NIRAV@m.test');
select tests.ok((select status = 'banned' and status_reason = 'ban_evasion' from public.profiles where id = '76000000-0000-0000-0000-000000000033'),
  'signing up again with a banned email starts banned');
update public.profiles set status = 'active', status_reason = 'appeal upheld' where id = '76000000-0000-0000-0000-000000000033';
select tests.ok(not exists (select 1 from private.banned_identities where email_hash = private.email_hash('nirav@m.test')), 'lifting a ban forgets the email hash');
update public.profiles set status = 'banned', status_reason = 'scam again' where id = '76000000-0000-0000-0000-000000000033';
set role authenticated;
select tests.as_user('76000000-0000-0000-0000-000000000033');
select tests.lives($$select public.request_account_deletion()$$, 'a banned member can still ask for their data to be erased');
select tests.throws($$select public.restore_account()$$, 'but cannot undo the ban by restoring');
reset role;
select tests.ok(exists (select 1 from private.banned_identities where email_hash = private.email_hash('nirav@m.test')), 'and the ban still holds for a future sign-up');
set role authenticated;
select tests.throws($$select * from private.banned_identities$$, 'members cannot read the ban list');

-- ---------- contact form ----------
set role anon;
select tests.lives($$insert into public.contact_messages (name, email, topic, message) values ('A', 'a@x.test', 'general', 'Hello there, a question')$$, 'the contact form accepts a message');
insert into public.contact_messages (name, email, topic, message) values ('A', 'a@x.test', 'general', 'Second message here');
insert into public.contact_messages (name, email, topic, message) values ('A', 'a@x.test', 'safety', 'Third message here!!');
select tests.throws($$insert into public.contact_messages (name, email, topic, message) values ('A', 'A@x.test', 'general', 'Fourth message here')$$,
  'more than 3 an hour from one email is refused, even straight through the API');
select tests.throws($$insert into public.contact_messages (name, email, topic, message, status) values ('B', 'b@x.test', 'general', 'Trying to set status', 'closed')$$,
  'callers cannot set the status');
reset role;
set role authenticated;
select tests.as_user('76000000-0000-0000-0000-000000000001');
select tests.throws($$select * from public.staff_contact_messages()$$, 'members cannot read the support inbox');
select tests.as_user('76000000-0000-0000-0000-000000000004');
select tests.ok((select topic = 'safety' from public.staff_contact_messages() limit 1), 'support staff see safety messages first');
select public.staff_set_contact_status((select id from public.staff_contact_messages() limit 1), 'closed');
select tests.ok((select count(*) = 2 from public.staff_contact_messages('new') where email = 'a@x.test'), 'and can close them');

-- ---------- staff member tools ----------
select tests.ok((select count(*) = 1 from public.staff_search_members('ivana@m')), 'staff can find a member by email');
select tests.ok((public.staff_member_detail('76000000-0000-0000-0000-000000000001') ->> 'email') = 'ivana@m.test', 'and open their record');
reset role;
select tests.ok(exists (select 1 from public.audit_logs where action = 'member.view' and target_id = '76000000-0000-0000-0000-000000000001'), 'opening a record is audited');
set role authenticated;
select tests.as_user('76000000-0000-0000-0000-000000000004');
select tests.throws($$select * from public.staff_search_members('a')$$, 'searches need at least 2 characters');
select tests.as_user('76000000-0000-0000-0000-000000000002');
select tests.throws($$select * from public.staff_search_members('ivana')$$, 'members cannot search other members');
select tests.throws($$select public.staff_member_detail('76000000-0000-0000-0000-000000000001')$$, 'or open records');
select tests.throws($$select * from public.staff_watchlist()$$, 'or see the watchlist');

-- ---------- notifications: likes digest ----------
reset role;
delete from public.notification_outbox where profile_id in ('76000000-0000-0000-0000-000000000001', '76000000-0000-0000-0000-000000000002');
set role authenticated;
select tests.as_user('76000000-0000-0000-0000-000000000002');
select public.swipe('76000000-0000-0000-0000-000000000001', 'like', null);
reset role;
select tests.ok((select count(*) = 2 from public.notification_outbox where profile_id = '76000000-0000-0000-0000-000000000001' and kind = 'likes'),
  'a new like queues one push and one email digest');
update public.notification_outbox set send_after = now() - interval '1 minute' where kind = 'likes';
update public.profiles set last_active_at = now() - interval '1 hour' where id = '76000000-0000-0000-0000-000000000001';
select tests.ok((select other_name = '1' from public.claim_notifications(200) where kind = 'likes' and channel = 'email' limit 1), 'the digest says how many likes are waiting');

-- ---------- dates: notifications and "Did you meet?" ----------
set role authenticated;
select tests.as_user('76000000-0000-0000-0000-000000000001');
select public.swipe('76000000-0000-0000-0000-000000000002', 'like', null);
select public.propose_date((select id from public.matches where user_a in ('76000000-0000-0000-0000-000000000001', '76000000-0000-0000-0000-000000000002') and user_b in ('76000000-0000-0000-0000-000000000001', '76000000-0000-0000-0000-000000000002')),
  'Third Wave Coffee', null, now() + interval '2 days', null);
reset role;
select tests.ok(exists (select 1 from public.notification_outbox where profile_id = '76000000-0000-0000-0000-000000000002' and kind = 'date_proposed'), 'the other person hears about a proposed date');
set role authenticated;
select tests.as_user('76000000-0000-0000-0000-000000000002');
select public.respond_to_date((select id from public.date_plans where status = 'proposed' and place_name = 'Third Wave Coffee'), true);
reset role;
select tests.ok(exists (select 1 from public.notification_outbox where profile_id = '76000000-0000-0000-0000-000000000001' and kind = 'date_confirmed'), 'the proposer hears when it is confirmed');
set role authenticated;
select tests.throws($$select public.submit_date_feedback((select id from public.date_plans where place_name = 'Third Wave Coffee'), 'met', 'great', true)$$,
  'feedback opens only after the date');
reset role;
update public.date_plans set starts_at = now() - interval '3 hours' where place_name = 'Third Wave Coffee';
set role authenticated;
select tests.as_user('76000000-0000-0000-0000-000000000002');
select public.submit_date_feedback((select id from public.date_plans where place_name = 'Third Wave Coffee'), 'met', 'not_for_me', false);
select tests.ok((select count(*) = 1 from public.date_feedback), 'you can see your own feedback');
select tests.as_user('76000000-0000-0000-0000-000000000001');
select tests.ok((select count(*) = 0 from public.date_feedback), 'but never the other person''s');
select tests.throws($$insert into public.date_feedback (plan_id, profile_id, outcome) select id, auth.uid(), 'met' from public.date_plans limit 1$$, 'feedback cannot be written directly');
select tests.as_user('76000000-0000-0000-0000-000000000004');
select tests.ok((select score >= 4 from public.staff_watchlist() where id = '76000000-0000-0000-0000-000000000001'), 'feeling unsafe after a date puts the other person on the watchlist');

-- ---------- notifications: photo review ----------
reset role;
insert into public.photos (profile_id, storage_path, position) values ('76000000-0000-0000-0000-000000000002', '76000000-0000-0000-0000-000000000002/9.webp', 1);
update public.photos set moderation_status = 'rejected' where storage_path = '76000000-0000-0000-0000-000000000002/9.webp';
select tests.ok(exists (select 1 from public.notification_outbox where profile_id = '76000000-0000-0000-0000-000000000002' and kind = 'photo_rejected'), 'a rejected photo tells its owner');
select tests.ok(exists (select 1 from public.notification_outbox where profile_id = '76000000-0000-0000-0000-000000000004' and kind = 'profile_live'), 'a first approved photo says you are visible');
reset role;
