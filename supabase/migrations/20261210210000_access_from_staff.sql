create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.app_role from public.staff s where s.user_id = auth.uid() and s.is_active), '')
$$;

create or replace function public.app_hotel_id()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is null then (select id from public.hotels order by id limit 1)
    else (select s.hotel_id from public.staff s where s.user_id = auth.uid() and s.is_active)
  end
$$;

create or replace function public.app_staff_id()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.staff where user_id = auth.uid() and is_active
$$;

create or replace function public.app_department()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select department from public.staff where user_id = auth.uid() and is_active
$$;

create or replace function public.app_is_supervisor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select is_supervisor from public.staff where user_id = auth.uid() and is_active), false)
$$;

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
      where me.user_id = auth.uid() and me.is_active),
    false)
$$;

create or replace function public.end_account_sessions(p_user uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from auth.sessions where user_id = p_user
$$;
revoke all on function public.end_account_sessions(uuid) from public, anon, authenticated;
grant execute on function public.end_account_sessions(uuid) to service_role;

create or replace function public.staff_access_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_active and not new.is_active then
    delete from public.push_subscriptions where staff_id = new.id;
    if old.user_id is not null then
      perform public.end_account_sessions(old.user_id);
    end if;
  end if;
  perform realtime.send(jsonb_build_object('active', new.is_active), 'account', 'inbox:' || new.id, true);
  return new;
end
$$;
revoke all on function public.staff_access_changed() from public, anon, authenticated;

drop trigger if exists staff_access_changed on public.staff;
create trigger staff_access_changed
  after update of is_active, app_role, hotel_id, department, is_supervisor, user_id on public.staff
  for each row
  when (old.is_active is distinct from new.is_active
     or old.app_role is distinct from new.app_role
     or old.hotel_id is distinct from new.hotel_id
     or old.department is distinct from new.department
     or old.is_supervisor is distinct from new.is_supervisor
     or old.user_id is distinct from new.user_id)
  execute function public.staff_access_changed();

