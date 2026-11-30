-- =====================================================================
-- MIGRATION: platform, step 1 (foundation for one account per employee)
--
-- Adds, without removing anything:
--   1. hotels, and a hotel on every row (one hotel today; ready for several)
--   2. the sign-in fields on the employee record (staff), filled from profiles
--   3. who is signed in, as an employee: app_staff_id(), app_department(), app_is_supervisor()
--   4. activity_log: who did what, and on whose behalf (insert-only)
--   5. on each request: who took it in charge and who resolved it
--
-- Safe with the app as deployed today: it only adds tables, columns, functions and
-- rules. The app keeps reading `profiles` until the release that switches it to
-- `staff`; `profiles` is dropped by step 2, with that release, not here.
-- Re-runnable. Applied with the Supabase CLI: `supabase db push --remote` (see README, Database).
--
-- Applied to the hotel's database on 2026-11-30, after a test on a local PostgreSQL
-- against a copy of the live table definitions (run twice, then checked).
-- =====================================================================

-- 1. Hotels ---------------------------------------------------------------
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

-- The hotel of the signed-in account (app_metadata.hotel_id in the signed session).
-- Until accounts carry one, and for the server's secret key, it is the only hotel.
-- With a second hotel, remove the fallback: a row must then name its hotel.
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

-- 2. The account, on the employee ------------------------------------------
-- An employee with no user_id has no sign-in. app_role is the access role
-- (lib/roles.ts); `role` stays the job (receptionist, housekeeper…).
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

-- Copy each linked account onto its employee. Two accounts on one employee cannot
-- be merged by a rule: stop and let a person choose (none on 2026-11-30).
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

-- Accounts with no employee stay in `profiles` only. Step 2 needs every account on
-- an employee; list the ones still to link with:
--   select username, display_name, role from public.profiles where staff_id is null;

-- The sign-in fields decide who someone is and what they may do: only the server
-- (secret key) writes them. Signed-in roles keep writing the HR fields, as before.
-- A column added to staff later is not writable from the app until it is granted here.
revoke insert, update on public.staff from authenticated;
grant insert (full_name, role, department, phone_number, shift_status, last_seen_at, skill_tags, is_present, last_clock_in)
  on public.staff to authenticated;
grant update (full_name, role, department, phone_number, shift_status, last_seen_at, skill_tags, is_present, last_clock_in)
  on public.staff to authenticated;

-- 3. The signed-in employee -------------------------------------------------
-- Looked up from the session's user id, so a change takes effect at once (nothing
-- to wait for in the session). `security definer`: they read staff whatever the
-- caller's row rules, and so can be used inside those rules.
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

-- 4. Activity log -----------------------------------------------------------
-- One line per action. The actor is the account that clicked; on_behalf_of is the
-- employee it was done for, when a supervisor acts for someone. Names are written
-- as they were at the time and the ids are plain numbers (no foreign key): a line
-- must survive the employee or the account it mentions.
create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  occurred_at timestamptz not null default now(),
  actor_user_id uuid default auth.uid(),
  actor_staff_id bigint default public.app_staff_id(),
  actor_name text not null,
  on_behalf_of_staff_id bigint,
  on_behalf_of_name text,
  action text not null,       -- 'request.resolve', 'account.disable'…
  entity text not null,       -- 'request', 'room', 'staff', 'account'…
  entity_id text,
  details jsonb not null default '{}'::jsonb
);
create index if not exists idx_activity_log_time on public.activity_log (hotel_id, occurred_at desc);
create index if not exists idx_activity_log_actor on public.activity_log (actor_staff_id, occurred_at desc);
create index if not exists idx_activity_log_entity on public.activity_log (entity, entity_id);

alter table public.activity_log enable row level security;
drop policy if exists platform_insert_activity on public.activity_log;
drop policy if exists platform_read_activity on public.activity_log;
-- anyone signed in writes lines, and only in their own name
create policy platform_insert_activity on public.activity_log for insert to authenticated
  with check (public.app_role() <> '' and actor_user_id = auth.uid() and actor_staff_id is not distinct from public.app_staff_id());
create policy platform_read_activity on public.activity_log for select to authenticated
  using (public.app_role() in ('admin', 'gm', 'it'));

-- Insert-only for everyone, the secret key included: a line is never changed or removed.
-- (A retention rule, when the hotel sets one, will need its own audited procedure.)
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

-- 5. Requests: who took it, who closed it ------------------------------------
-- assigned_staff_id stays the employee the request is done by (or for);
-- these two are the employee who clicked. Empty on requests from before.
alter table public.reclamations
  add column if not exists acknowledged_by_staff_id bigint references public.staff (id) on delete set null,
  add column if not exists resolved_by_staff_id bigint references public.staff (id) on delete set null;

-- =====================================================================
-- CHECKS (read-only; run after the migration)
--   select count(*) from public.hotels;                                    -- 1
--   select count(*) from public.staff where hotel_id is null;              -- 0
--   select count(*) from public.profiles where staff_id is not null;       -- = next line
--   select count(*) from public.staff where user_id is not null;
--   select s.full_name, s.username, s.app_role from public.staff s where s.user_id is not null;
-- =====================================================================
