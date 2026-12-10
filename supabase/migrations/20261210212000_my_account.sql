-- The signed-in account as the app sees it, read from its employee record on every page
-- (lib/server/session.ts): none once the account is disabled. Only adds; re-runnable.

create or replace function public.my_account()
returns table (staff_id bigint, role text, username text, full_name text, department text, is_supervisor boolean, must_change_password boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.app_role, s.username, s.full_name, s.department, s.is_supervisor, s.must_change_password
  from public.staff s
  where s.user_id = auth.uid() and s.is_active
$$;

revoke all on function public.my_account() from public, anon;
grant execute on function public.my_account() to authenticated;

-- Check after running (as an account): select * from public.my_account();
