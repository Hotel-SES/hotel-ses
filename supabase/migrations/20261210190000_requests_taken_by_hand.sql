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

