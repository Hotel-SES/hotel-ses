-- Requests are no longer given to someone automatically: whoever takes one has it, or a
-- team lead gives it out. The app tells the people who could take a new one, so it
-- needs all of them, not the first:
--   * staff_available_now(): every active member of a service who can take a request
--     now (present, not absent today, on shift; no hours on file counts on presence).
-- first_available_staff() stays until the app that calls it is gone (a later migration).
-- Only adds; re-runnable.

create or replace function public.staff_available_now(p_department text)
returns setof bigint
language sql
stable
security definer
set search_path = ''
as $$
  with clock as (select (now() at time zone 'Africa/Tunis') as hotel_now)
  select s.id
  from public.staff s, clock
  where s.department = p_department
    and s.is_active
    and s.is_present
    and not exists (
      select 1 from public.absences a
      where a.staff_id = s.id and clock.hotel_now::date between a.starts_on and a.ends_on
    )
    and (
      not exists (select 1 from public.work_schedule w where w.staff_id = s.id)
      or public.staff_on_shift(s.id, clock.hotel_now)
    )
$$;

revoke all on function public.staff_available_now(text) from public, anon;
grant execute on function public.staff_available_now(text) to authenticated, service_role;

-- Check after running:
--   select public.staff_available_now('HOUSEKEEPING');
