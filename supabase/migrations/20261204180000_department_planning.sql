-- =====================================================================
-- MIGRATION: each service plans its own crew
--
--   chef de service    staff.is_supervisor, now for any service (it was a team lead
--                      of the technical service or housekeeping only). Set by HR in
--                      Personnel, through the server (sign-in fields are not
--                      writable from the app)
--   who reads          HR, management, the IT manager and the admin: every service;
--                      a chef: their own service; anyone: their own hours (shown in
--                      their calendar)
--   who writes         HR and the admin: every service; a chef: the people of their
--                      own service (hours, dated days, absences)
--
-- Replaces the hours_read and hours_write rules of 20261130200000_hours_calendar.sql
-- on work_schedule, shift_entries and absences. Re-runnable.
-- =====================================================================

-- Is this employee in the signed-in chef's service? `security definer`: reads staff
-- whatever the caller's row rules, so it can be used inside them.
create or replace function public.app_chef_of(p_staff bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select me.is_supervisor and me.department = s.department
       from public.staff me
       join public.staff s on s.id = p_staff
      where me.user_id = auth.uid()),
    false)
$$;
revoke all on function public.app_chef_of(bigint) from public, anon;
grant execute on function public.app_chef_of(bigint) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['work_schedule', 'shift_entries', 'absences'] loop
    execute format('drop policy if exists hours_read on public.%I', t);
    execute format('drop policy if exists hours_write on public.%I', t);
    execute format($p$
      create policy hours_read on public.%I for select to authenticated using (
        public.app_role() in ('rh', 'gm', 'it', 'admin')
        or staff_id = public.app_staff_id()
        or public.app_chef_of(staff_id)
      )$p$, t);
    execute format($p$
      create policy hours_write on public.%I for all to authenticated
        using (public.app_role() in ('rh', 'admin') or public.app_chef_of(staff_id))
        with check (public.app_role() in ('rh', 'admin') or public.app_chef_of(staff_id))$p$, t);
  end loop;
end $$;

-- Check after running:
--   select tablename, policyname, qual from pg_policies
--    where schemaname = 'public' and tablename in ('work_schedule', 'shift_entries', 'absences') order by 1, 2;
