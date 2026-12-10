-- Appeals, blocked-people list, report de-duplication, photo position in the review queue.
\set ON_ERROR_STOP on
\set QUIET on

select tests.member('77000000-0000-0000-0000-000000000001', 'Trisha',   'woman', '{man}',   '1996-01-01', 12.97, 77.59);
select tests.member('77000000-0000-0000-0000-000000000002', 'Udit',   'man',   '{woman}', '1995-01-01', 12.97, 77.59);
select tests.member('77000000-0000-0000-0000-000000000003', 'Vikas',  'man',   '{woman}', '1994-01-01', 12.97, 77.59);
select tests.member('77000000-0000-0000-0000-000000000004', 'Wamiqa', 'woman', '{man}',   '1990-01-01', 12.97, 77.59);
insert into public.staff_roles (user_id, role) values ('77000000-0000-0000-0000-000000000004', 'moderator'), ('77000000-0000-0000-0000-000000000004', 'support');

-- ---------- appeals ----------
set role authenticated;
select tests.as_user('77000000-0000-0000-0000-000000000001');
select tests.throws($$select public.submit_appeal('Please look at this again, thank you.')$$, 'an active member has nothing to appeal');
reset role;
update public.profiles set status = 'suspended', status_reason = 'report' where id = '77000000-0000-0000-0000-000000000003';
set role authenticated;
select tests.as_user('77000000-0000-0000-0000-000000000003');
select tests.throws($$select public.submit_appeal('short')$$, 'an appeal needs a few words');
select tests.lives($$select public.submit_appeal('I think this was a misunderstanding. Please review my chats.')$$, 'a suspended member can appeal');
select tests.ok(public.my_open_appeal() is not null, 'and sees that the appeal is open');
select tests.throws($$select public.submit_appeal('Another appeal while the first is open.')$$, 'one open appeal at a time');
reset role;
select tests.ok((select topic = 'appeal' and user_id = '77000000-0000-0000-0000-000000000003' and email = 'vikas@m.test' and status = 'new'
                 from public.contact_messages where topic = 'appeal' and user_id = '77000000-0000-0000-0000-000000000003'),
  'the appeal reaches the support inbox with the account email');
insert into public.contact_messages (name, email, topic, message) values ('Someone', 'someone-77@example.com', 'general', 'A general question about Cubdles.');
set role authenticated;
select tests.as_user('77000000-0000-0000-0000-000000000004');
select tests.ok((select topic from public.staff_contact_messages('new', 500) where email in ('vikas@m.test', 'someone-77@example.com') limit 1) = 'appeal',
  'appeals sort above general questions for staff');
select tests.as_user('77000000-0000-0000-0000-000000000001');
select tests.throws($$select * from public.staff_contact_messages('new', 10)$$, 'members cannot read the support inbox');

-- ---------- blocked-people list ----------
select tests.as_user('77000000-0000-0000-0000-000000000001');
insert into public.blocks (blocker_id, blocked_id) values ('77000000-0000-0000-0000-000000000001', '77000000-0000-0000-0000-000000000002');
select tests.ok((select count(*) = 1 and bool_and(display_name = 'Udit') from public.my_blocks()), 'you can see who you blocked');
select tests.as_user('77000000-0000-0000-0000-000000000002');
select tests.ok((select count(*) = 0 from public.my_blocks()), 'the blocked person does not see the block');
delete from public.blocks where blocker_id = '77000000-0000-0000-0000-000000000001';
reset role;
select tests.ok((select count(*) = 1 from public.blocks where blocker_id = '77000000-0000-0000-0000-000000000001'), 'and cannot remove it');
set role authenticated;
select tests.as_user('77000000-0000-0000-0000-000000000001');
delete from public.blocks where blocker_id = '77000000-0000-0000-0000-000000000001' and blocked_id = '77000000-0000-0000-0000-000000000002';
select tests.ok((select count(*) = 0 from public.my_blocks()), 'you can unblock');

-- ---------- report de-duplication ----------
select tests.lives($$select public.create_report('77000000-0000-0000-0000-000000000002', 'spam', 'Keeps sending links.')$$, 'first report');
select tests.lives($$select public.create_report('77000000-0000-0000-0000-000000000002', 'offline_safety', 'Asked for my address.')$$, 'second report about the same person');
reset role;
select tests.ok((select count(*) = 1 from public.reports where reporter_id = '77000000-0000-0000-0000-000000000001'), 'repeat reports join the open one');
select tests.ok((select priority = 'urgent' and details like '%Keeps sending links.%' and details like '%Also reported for: offline_safety%' and details like '%Asked for my address.%'
                 from public.reports where reporter_id = '77000000-0000-0000-0000-000000000001'),
  'the open report keeps every detail and becomes urgent');
update public.reports set status = 'dismissed' where reporter_id = '77000000-0000-0000-0000-000000000001';
set role authenticated;
select tests.as_user('77000000-0000-0000-0000-000000000001');
select public.create_report('77000000-0000-0000-0000-000000000002', 'spam', 'Again.');
reset role;
select tests.ok((select count(*) = 2 from public.reports where reporter_id = '77000000-0000-0000-0000-000000000001'), 'a closed report does not swallow a new one');

-- ---------- photo queue position ----------
insert into public.photos (profile_id, storage_path, position) values ('77000000-0000-0000-0000-000000000004', '77000000-0000-0000-0000-000000000004/5.webp', 1);
set role authenticated;
select tests.as_user('77000000-0000-0000-0000-000000000004');
select tests.ok((select photo_position = 1 from public.staff_pending_photos(200) where storage_path = '77000000-0000-0000-0000-000000000004/5.webp'),
  'reviewers see which position a photo holds');
select tests.as_user('77000000-0000-0000-0000-000000000001');
select tests.throws($$select * from public.staff_pending_photos(10)$$, 'members cannot see the photo queue');
reset role;
