-- New notification kinds (added on their own: Postgres needs new enum values committed before use).
alter type public.notification_kind add value if not exists 'likes';
alter type public.notification_kind add value if not exists 'date_proposed';
alter type public.notification_kind add value if not exists 'date_confirmed';
alter type public.notification_kind add value if not exists 'profile_live';
alter type public.notification_kind add value if not exists 'photo_rejected';
