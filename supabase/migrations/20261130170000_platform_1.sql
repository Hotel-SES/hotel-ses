create table if not exists public.hotels (
  id bigint generated always as identity primary key,
  name text not null,
  created_at timestamptz not null default now()
);
insert into public.hotels (name)
select 'Hôtel Méditerranée Thalasso Golf Hammamet'
where not exists (select 1 from public.hotels);

alter table public.hotels enable row level security;
drop policy if exists platform_read_hotels on public.hotels;
create policy platform_read_hotels on public.hotels for select to authenticated using (public.app_role() <> '');

create or replace function public.app_hotel_id()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    nullif(auth.jwt() -> 'app_metadata' ->> 'hotel_id', '')::bigint,
    (select id from public.hotels order by id limit 1)
  )
$$;

do $$
declare t text;
begin
  foreach t in array array['rooms', 'residents', 'staff', 'reclamations', 'departments'] loop
    execute format('alter table public.%I add column if not exists hotel_id bigint references public.hotels (id)', t);
    execute format('update public.%I set hotel_id = (select id from public.hotels order by id limit 1) where hotel_id is null', t);
    execute format('alter table public.%I alter column hotel_id set default public.app_hotel_id()', t);
    execute format('alter table public.%I alter column hotel_id set not null', t);
    execute format('create index if not exists idx_%s_hotel on public.%I (hotel_id)', t, t);
  end loop;
end $$;

alter table public.staff
  add column if not exists user_id uuid unique references auth.users (id) on delete set null,
  add column if not exists username text unique check (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  add column if not exists app_role text check (app_role in ('reception', 'rh', 'gm', 'admin', 'it', 'maintenance', 'housekeeping')),
  add column if not exists is_active boolean not null default true,
  add column if not exists must_change_password boolean not null default false,
  add column if not exists is_supervisor boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'staff_sign_in_complete' and conrelid = 'public.staff'::regclass) then
    alter table public.staff
      add constraint staff_sign_in_complete check (user_id is null or (username is not null and app_role is not null));
  end if;
end $$;

do $$
begin
  if exists (select 1 from public.profiles where staff_id is not null group by staff_id having count(*) > 1) then
    raise exception 'Two accounts are linked to the same employee: unlink one in the app (Comptes), then run this again.';
  end if;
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

revoke insert, update on public.staff from authenticated;
grant insert (full_name, role, department, phone_number, shift_status, last_seen_at, skill_tags, is_present, last_clock_in)
  on public.staff to authenticated;
grant update (full_name, role, department, phone_number, shift_status, last_seen_at, skill_tags, is_present, last_clock_in)
  on public.staff to authenticated;

create or replace function public.app_staff_id()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.staff where user_id = auth.uid()
$$;

create or replace function public.app_department()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select department from public.staff where user_id = auth.uid()
$$;

create or replace function public.app_is_supervisor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select is_supervisor from public.staff where user_id = auth.uid()), false)
$$;

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  occurred_at timestamptz not null default now(),
  actor_user_id uuid default auth.uid(),
  actor_staff_id bigint default public.app_staff_id(),
  actor_name text not null,
  on_behalf_of_staff_id bigint,
  on_behalf_of_name text,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb
);
create index if not exists idx_activity_log_time on public.activity_log (hotel_id, occurred_at desc);
create index if not exists idx_activity_log_actor on public.activity_log (actor_staff_id, occurred_at desc);
create index if not exists idx_activity_log_entity on public.activity_log (entity, entity_id);

alter table public.activity_log enable row level security;
drop policy if exists platform_insert_activity on public.activity_log;
drop policy if exists platform_read_activity on public.activity_log;
create policy platform_insert_activity on public.activity_log for insert to authenticated
  with check (public.app_role() <> '' and actor_user_id = auth.uid() and actor_staff_id is not distinct from public.app_staff_id());
create policy platform_read_activity on public.activity_log for select to authenticated
  using (public.app_role() in ('admin', 'gm', 'it'));

create or replace function public.activity_log_is_insert_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'activity_log is insert-only';
end $$;

drop trigger if exists activity_log_no_change on public.activity_log;
create trigger activity_log_no_change
  before update or delete on public.activity_log
  for each row execute function public.activity_log_is_insert_only();
drop trigger if exists activity_log_no_truncate on public.activity_log;
create trigger activity_log_no_truncate
  before truncate on public.activity_log
  for each statement execute function public.activity_log_is_insert_only();

alter table public.reclamations
  add column if not exists acknowledged_by_staff_id bigint references public.staff (id) on delete set null,
  add column if not exists resolved_by_staff_id bigint references public.staff (id) on delete set null;

