-- =====================================================================
-- MIGRATION: platform, step 2 (every account is an employee)
--
--   1. An employee record for each account that has none, so that every
--      account is on an employee.
--   2. While the previous release is still being served: whatever it writes to
--      `profiles` is copied onto the employee, so both stay the same.
--
-- From the release that goes with this file, the app reads and writes accounts on
-- `staff` only. `profiles` and the copying trigger are removed by step 3, once that
-- release is confirmed in service. Only adds; re-runnable.
-- =====================================================================

-- 1. An employee for each account without one --------------------------------
-- The job and service are a starting point taken from the access role; HR corrects
-- them in Personnel. Off shift and not present: the record is not a schedule.
do $$
declare
  p record;
  new_id bigint;
begin
  for p in select * from public.profiles where staff_id is null order by created_at loop
    insert into public.staff (full_name, role, department, shift_status, is_present, skill_tags)
    values (
      p.display_name,
      case p.role when 'reception' then 'receptionist' when 'rh' then 'hr_specialist' else 'manager' end,
      case p.role when 'reception' then 'RECEPTION' when 'rh' then 'HUMAN_RESOURCES' else 'MANAGEMENT' end,
      'OFF_SHIFT',
      false,
      '{}'
    )
    returning id into new_id;
    update public.profiles set staff_id = new_id where id = p.id;
  end loop;
end $$;

update public.staff s
set user_id = p.id,
    username = p.username,
    app_role = p.role,
    is_active = p.is_active,
    must_change_password = p.must_change_password
from public.profiles p
where p.staff_id = s.id
  and s.user_id is distinct from p.id;

-- 2. Keep the employee in step with `profiles` ---------------------------------
create or replace function public.profiles_mirror_to_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.staff set user_id = null, username = null, app_role = null, is_supervisor = false
    where username = old.username;
    return old;
  end if;

  -- the account left another employee: that one has no sign-in any more
  update public.staff set user_id = null, username = null, app_role = null, is_supervisor = false
  where user_id = new.id and id is distinct from new.staff_id;

  if new.staff_id is not null then
    update public.staff
    set user_id = new.id,
        username = new.username,
        app_role = new.role,
        is_active = new.is_active,
        must_change_password = new.must_change_password
    where id = new.staff_id;
  end if;
  return new;
end $$;

drop trigger if exists profiles_mirror on public.profiles;
create trigger profiles_mirror
  after insert or update or delete on public.profiles
  for each row execute function public.profiles_mirror_to_staff();

-- =====================================================================
-- CHECKS (read-only; run after the migration)
--   select count(*) from public.profiles where staff_id is null;          -- 0
--   select count(*) from public.profiles;                                  -- = next line
--   select count(*) from public.staff where user_id is not null;
-- =====================================================================
