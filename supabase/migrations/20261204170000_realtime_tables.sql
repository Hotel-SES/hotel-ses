-- =====================================================================
-- MIGRATION: every table the app listens to is in the realtime publication
--
-- On 2026-12-04 Realtime refused the app's live-updates channel with « Unable to
-- subscribe … table: departments … check Realtime is enabled »: departments was not in
-- supabase_realtime (supabase/migrations_realtime.sql, outside migrations/, had added it
-- by hand once). One missing table makes Realtime refuse the whole channel, so rooms,
-- requests, staff, messages and reminders stopped updating live too.
--
-- The tables below are the ones the app subscribes to (components/app/RealtimeRefresh.tsx,
-- NotificationBell.tsx, LiveBadges.tsx). Each subscriber still receives only rows its
-- role may read. Only adds; re-runnable.
-- =====================================================================

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['rooms', 'reclamations', 'staff', 'departments', 'messages', 'conversation_members', 'reminders', 'notifications'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- Check after running:
--   select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by 1;
