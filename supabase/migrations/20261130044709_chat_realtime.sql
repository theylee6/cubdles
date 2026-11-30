-- Reactions travel as signals on the private chat channel (members only) instead of table change
-- feeds, because deleted rows can't be filtered per conversation. Default replica identity is enough
-- for message updates (unsend), which are checked against row-level security.
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime drop table public.message_reactions;
  end if;
end $$;
alter table public.messages replica identity default;
alter table public.message_reactions replica identity default;
