-- Messenger v2: kinds, replies, reactions, unsend, photo unlock, mute/hide, unmatch feedback (migration chat_v2).
\set ON_ERROR_STOP on
\set QUIET on

select tests.member('74000000-0000-0000-0000-000000000001', 'Anaya',  'woman', '{man}',   '1995-01-01', 19.07, 72.87);
select tests.member('74000000-0000-0000-0000-000000000002', 'Rehan',  'man',   '{woman}', '1994-01-01', 19.07, 72.87);
select tests.member('74000000-0000-0000-0000-000000000003', 'Kiaan', 'man',   '{woman}', '1993-01-01', 19.07, 72.87);
insert into public.matches (id, user_a, user_b) values
  ('7c000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000002'),
  ('7c000000-0000-0000-0000-000000000002', '74000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000003');

-- Uploaded files (as storage would record them).
insert into storage.objects (bucket_id, name) values
  ('chat-media', '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000001.webm'),
  ('chat-media', '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000002.webp'),
  ('chat-media', '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000002/7f000000-0000-0000-0000-000000000003.webp');

set role authenticated;
select tests.as_user('74000000-0000-0000-0000-000000000001');

-- ---------- kinds ----------
select tests.ok((public.send_message('7c000000-0000-0000-0000-000000000001', 'Hi Ravi', '7d000000-0000-0000-0000-000000000001')).kind = 'text', 'text is the default kind');
select tests.ok((public.send_message('7c000000-0000-0000-0000-000000000001', '', gen_random_uuid(), 'voice', null,
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000001.webm',
  '{"duration_ms": 4200, "waveform": [0.1, 0.5, 0.9]}')).media ->> 'duration_ms' = '4200', 'voice notes are stored with their duration');
select tests.throws($$select public.send_message('7c000000-0000-0000-0000-000000000001', '', gen_random_uuid(), 'voice', null,
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000001.webm', '{"duration_ms": 4200}')$$,
  'the same file cannot be sent twice');
select tests.throws($$select public.send_message('7c000000-0000-0000-0000-000000000001', '', gen_random_uuid(), 'voice', null,
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000009.webm', '{"duration_ms": 4200}')$$,
  'a voice note needs an uploaded file');
select tests.throws($$select public.send_message('7c000000-0000-0000-0000-000000000001', '', gen_random_uuid(), 'voice', null,
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000002/7f000000-0000-0000-0000-000000000003.webp', '{"duration_ms": 4200}')$$,
  'you cannot send someone else''s upload');
select tests.throws($$select public.send_message('7c000000-0000-0000-0000-000000000001', '', gen_random_uuid(), 'voice', null,
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000001.webm', '{"duration_ms": 900000}')$$,
  'voice notes are at most a minute');
select tests.lives($$select public.send_message('7c000000-0000-0000-0000-000000000001', '', gen_random_uuid(), 'gif', null, null,
  '{"url": "https://media2.giphy.com/media/abc123/giphy.webp", "width": 200, "height": 150, "title": "hug"}')$$, 'GIFs from GIPHY are accepted');
select tests.throws($$select public.send_message('7c000000-0000-0000-0000-000000000001', '', gen_random_uuid(), 'gif', null, null,
  '{"url": "https://evil.example.com/x.gif", "width": 200, "height": 150}')$$, 'GIFs from anywhere else are refused');
select tests.throws($$select public.send_message('7c000000-0000-0000-0000-000000000001', 'hi', gen_random_uuid(), 'text', null, null, '{"url": "x"}')$$,
  'text messages cannot carry attachments');

-- ---------- photos unlock after 3 messages each ----------
select tests.throws($$select public.send_message('7c000000-0000-0000-0000-000000000001', '', gen_random_uuid(), 'photo', null,
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000002.webp', '{"width": 800, "height": 600}')$$,
  'photos are locked until both people have talked a little');
select tests.ok((public.chat_state('7c000000-0000-0000-0000-000000000001') ->> 'photos_unlocked')::boolean = false, 'chat state says photos are locked');
select tests.as_user('74000000-0000-0000-0000-000000000002');
select public.send_message('7c000000-0000-0000-0000-000000000001', 'Hey Asha', gen_random_uuid());
select public.send_message('7c000000-0000-0000-0000-000000000001', 'How was your day?', gen_random_uuid());
select public.send_message('7c000000-0000-0000-0000-000000000001', 'Coffee sometime?', gen_random_uuid());
select tests.as_user('74000000-0000-0000-0000-000000000001');
select tests.ok((public.chat_state('7c000000-0000-0000-0000-000000000001') ->> 'photos_unlocked')::boolean, 'photos unlock once both have sent 3');
select tests.lives($$select public.send_message('7c000000-0000-0000-0000-000000000001', 'me at the beach', gen_random_uuid(), 'photo', null,
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000002.webp', '{"width": 800, "height": 600}')$$,
  'then photos can be sent, with a caption');

-- ---------- replies ----------
select tests.ok((public.send_message('7c000000-0000-0000-0000-000000000001', 'Yes please!', gen_random_uuid(), 'text',
  (select id from public.messages where body = 'Coffee sometime?'))).reply_to_id is not null, 'replies point at the quoted message');
select tests.throws($$select public.send_message('7c000000-0000-0000-0000-000000000002', 'cross-chat', gen_random_uuid(), 'text',
  (select id from public.messages where body = 'Coffee sometime?'))$$, 'you cannot quote a message from another conversation');

-- ---------- reactions ----------
select public.react_to_message((select id from public.messages where body = 'Coffee sometime?'), '🤗');
select tests.ok((select emoji = '🤗' from public.message_reactions where profile_id = auth.uid()), 'reactions are saved');
select public.react_to_message((select id from public.messages where body = 'Coffee sometime?'), '❤️');
select tests.ok((select count(*) = 1 and min(emoji) = '❤️' from public.message_reactions where profile_id = auth.uid()), 'reacting again changes your reaction');
select tests.throws($$select public.react_to_message((select id from public.messages where body = 'Coffee sometime?'), '🍆')$$, 'only the offered reactions are allowed');
select tests.throws($$insert into public.message_reactions (message_id, profile_id, match_id, emoji) select id, auth.uid(), match_id, '👍' from public.messages limit 1$$,
  'reactions cannot be written directly');
select tests.as_user('74000000-0000-0000-0000-000000000003');
select tests.ok((select count(*) = 0 from public.message_reactions), 'outsiders cannot see reactions');
select tests.throws($$select public.react_to_message((select id from public.messages limit 1), '👍')$$, 'outsiders cannot react');

-- ---------- unsend ----------
select tests.as_user('74000000-0000-0000-0000-000000000002');
select tests.throws($$select public.unsend_message((select id from public.messages where body = 'Hi Ravi'))$$, 'you cannot unsend someone else''s message');
select tests.as_user('74000000-0000-0000-0000-000000000001');
select tests.ok((public.unsend_message((select id from public.messages where body = 'Hi Ravi'))).unsent_at is not null, 'you can unsend your own recent message');
select tests.ok((select body = '' and media_path is null from public.messages where client_id = '7d000000-0000-0000-0000-000000000001'), 'unsent content is gone for members');
select tests.ok((select last_message_preview <> 'Hi Ravi' from public.my_conversations() where match_id = '7c000000-0000-0000-0000-000000000001'), 'and from the conversation list');
reset role;
select tests.ok((select body = 'Hi Ravi' from private.unsent_messages), 'moderators keep the original for reports');
update public.messages set created_at = now() - interval '1 hour' where body = 'Yes please!';
set role authenticated;
select tests.as_user('74000000-0000-0000-0000-000000000001');
select tests.throws($$select public.unsend_message((select id from public.messages where body = 'Yes please!'))$$, 'after 15 minutes a message can''t be unsent');

-- ---------- conversation list ----------
select tests.as_user('74000000-0000-0000-0000-000000000002');
select tests.ok((select last_message_kind = 'photo' and last_message_preview = 'Photo' and not last_message_mine from public.my_conversations() where match_id = '7c000000-0000-0000-0000-000000000001'),
  'the list shows the kind of the last message and whose turn it is');
select public.set_conversation_settings('7c000000-0000-0000-0000-000000000001', now() + interval '8 hours', false);
select tests.ok((select muted from public.my_conversations() where match_id = '7c000000-0000-0000-0000-000000000001'), 'conversations can be muted');
select tests.ok(public.unread_conversations_count() = 0, 'muted conversations don''t count in the badge');
reset role;
delete from public.notification_outbox where profile_id = '74000000-0000-0000-0000-000000000002';
set role authenticated;
select tests.as_user('74000000-0000-0000-0000-000000000001');
select public.send_message('7c000000-0000-0000-0000-000000000001', 'Are you there?', gen_random_uuid());
reset role;
select tests.ok(not exists (select 1 from public.notification_outbox where profile_id = '74000000-0000-0000-0000-000000000002'), 'muted conversations send no notifications');
set role authenticated;
select tests.as_user('74000000-0000-0000-0000-000000000002');
select public.set_conversation_settings('7c000000-0000-0000-0000-000000000001', null, true);
select tests.ok((select hidden and not muted from public.my_conversations() where match_id = '7c000000-0000-0000-0000-000000000001'), 'conversations can be hidden (and unmuted)');
select tests.as_user('74000000-0000-0000-0000-000000000001');
select public.send_message('7c000000-0000-0000-0000-000000000001', 'Hello again', gen_random_uuid());
select tests.as_user('74000000-0000-0000-0000-000000000002');
select tests.ok((select not hidden from public.my_conversations() where match_id = '7c000000-0000-0000-0000-000000000001'), 'a new message brings a hidden chat back');
select tests.throws($$select public.set_conversation_settings('7c000000-0000-0000-0000-000000000002', null, true)$$, 'you can only change your own conversations');
select tests.ok((select count(*) = 1 from public.conversation_settings), 'and only see your own settings');

-- ---------- media access ----------
reset role;
select tests.ok(public.chat_media_allowed('74000000-0000-0000-0000-000000000002',
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000002.webp'), 'the match can open a sent photo');
select tests.ok(not public.chat_media_allowed('74000000-0000-0000-0000-000000000003',
  '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/7f000000-0000-0000-0000-000000000002.webp'), 'outsiders cannot');
set role authenticated;
select tests.as_user('74000000-0000-0000-0000-000000000001');
select tests.throws($$select public.chat_media_allowed(auth.uid(), 'x')$$, 'members cannot call the media check themselves');
select tests.lives($$insert into storage.objects (bucket_id, name) values ('chat-media', '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000001/' || gen_random_uuid() || '.webm')$$,
  'members upload into their own match folder');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('chat-media', '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000002/' || gen_random_uuid() || '.webm')$$,
  'but not as someone else');
select tests.as_user('74000000-0000-0000-0000-000000000003');
select tests.throws($$insert into storage.objects (bucket_id, name) values ('chat-media', '7c000000-0000-0000-0000-000000000001/74000000-0000-0000-0000-000000000003/' || gen_random_uuid() || '.webm')$$,
  'and not into a conversation they''re not in');
select tests.ok((select count(*) = 0 from storage.objects where bucket_id = 'chat-media'), 'members cannot list chat media');

-- ---------- unmatch feedback ----------
select tests.as_user('74000000-0000-0000-0000-000000000001');
select public.unmatch('7c000000-0000-0000-0000-000000000002', 'made_uncomfortable');
reset role;
select tests.ok((select unmatch_feedback = 'made_uncomfortable' from public.matches where id = '7c000000-0000-0000-0000-000000000002'), 'unmatch can record why');
reset role;
