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

