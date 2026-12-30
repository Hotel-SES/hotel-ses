drop policy if exists platform_insert_activity on public.activity_log;
revoke insert, update, delete, truncate on public.activity_log from anon, authenticated;
