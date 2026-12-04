-- =====================================================================
-- MIGRATION: services and fonctions, one model (« Configuration »)
--
--   departments.archived_at     a service is archived, never deleted: what names it keeps it
--   departments.system          Réception, Service technique, Gouvernance: the app's code
--                               depends on them (team workspaces, requests); renamed, never archived
--   list_items.access_role      a fonction (list 'job') gives its holders an access (lib/roles.ts)
--   list_items.locked           « Administrateur »: the only fonction with access admin;
--                               never renamed, moved, archived or given another access
--   list_items.department       now required for a fonction: the service it belongs to
--
-- Services and fonctions are edited by the IT manager and the admin only (« Configuration »).
-- HR no longer writes services. An employee is given a fonction of their own service
-- (trigger staff_job_offered). Existing people keep their access as it is.
-- Only adds; re-runnable.
-- =====================================================================

-- 1. Services ----------------------------------------------------------------
alter table public.departments
  add column if not exists archived_at timestamptz,
  add column if not exists system boolean not null default false;

update public.departments set system = true
where code in ('RECEPTION', 'TECHNICAL', 'HOUSEKEEPING') and not system;

-- Row rules: every policy so far is dropped, whatever its name (some were made outside
-- the migrations); then everyone signed in reads their hotel's services, and the IT
-- manager and the admin write them.
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'departments' loop
    execute format('drop policy %I on public.departments', p.policyname);
  end loop;
end $$;
alter table public.departments enable row level security;
create policy departments_read on public.departments for select to authenticated
  using (public.app_role() <> '' and hotel_id = public.app_hotel_id());
create policy departments_insert on public.departments for insert to authenticated
  with check (public.app_role() in ('it', 'admin') and hotel_id = public.app_hotel_id());
create policy departments_update on public.departments for update to authenticated
  using (public.app_role() in ('it', 'admin') and hotel_id = public.app_hotel_id())
  with check (public.app_role() in ('it', 'admin') and hotel_id = public.app_hotel_id());

-- no delete: a service is archived. `system` and `code` are never written by the app.
revoke all on public.departments from anon, authenticated;
grant select on public.departments to authenticated;
grant insert (code, name, icon, receives_requests) on public.departments to authenticated;
grant update (name, icon, receives_requests, archived_at, updated_at) on public.departments to authenticated;

-- A system service is never archived; a code never changes; an archived service receives nothing.
create or replace function public.departments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.code is distinct from old.code then
    raise exception 'Le code d’un service ne change pas.' using errcode = '23514';
  end if;
  if old.system and new.archived_at is not null then
    raise exception 'Le service % est utilisé par l’application : il ne peut pas être archivé.', old.name using errcode = '23514';
  end if;
  if new.archived_at is not null and new.receives_requests then
    raise exception 'Un service archivé ne reçoit pas de demandes.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists departments_guard on public.departments;
create trigger departments_guard
  before update on public.departments
  for each row execute function public.departments_guard();

-- 2. Fonctions -----------------------------------------------------------------
alter table public.list_items
  add column if not exists access_role text,
  add column if not exists locked boolean not null default false;
alter table public.list_items drop constraint if exists list_items_access_role_check;
alter table public.list_items add constraint list_items_access_role_check
  check (access_role is null or access_role in ('reception', 'rh', 'gm', 'maintenance', 'housekeeping', 'staff', 'it', 'admin'));

-- 3. Backfill, once: each fonction's service and access ----------------------
-- The service: the app's former mapping for the codes it knew; else the service most of
-- its holders are in; else the first service. The access: the access the app gave
-- with that job until now; « staff » for every other.
update public.list_items i
set department = coalesce(
  (select v.department from (values
     ('receptionist', 'RECEPTION'), ('maintenance', 'TECHNICAL'),
     ('governance', 'HOUSEKEEPING'), ('housekeeper', 'HOUSEKEEPING'),
     ('chef', 'FOOD_AND_BEVERAGE'), ('cook', 'FOOD_AND_BEVERAGE'), ('waiter', 'FOOD_AND_BEVERAGE'), ('bartender', 'FOOD_AND_BEVERAGE'),
     ('concierge', 'CONCIERGE'), ('bellboy', 'CONCIERGE'),
     ('security_officer', 'SECURITY'), ('spa_therapist', 'SPA_AND_WELLNESS'),
     ('accountant', 'FINANCE_AND_ACCOUNTING'), ('hr_specialist', 'HUMAN_RESOURCES'),
     ('manager', 'MANAGEMENT'), ('it_manager', 'MANAGEMENT'), ('master', 'MANAGEMENT')
   ) as v (code, department)
   where v.code = i.code
     and exists (select 1 from public.departments d where d.code = v.department and d.hotel_id = i.hotel_id)),
  (select s.department from public.staff s
   where s.role = i.code and s.hotel_id = i.hotel_id and s.department is not null
   group by s.department order by count(*) desc, s.department limit 1),
  (select d.code from public.departments d where d.hotel_id = i.hotel_id order by d.id limit 1)
)
where i.list = 'job' and i.department is null;

update public.list_items i
set access_role = case i.code
  when 'receptionist' then 'reception'
  when 'maintenance' then 'maintenance'
  when 'governance' then 'housekeeping'
  when 'housekeeper' then 'housekeeping'
  when 'hr_specialist' then 'rh'
  when 'manager' then 'gm'
  when 'it_manager' then 'it'
  when 'master' then 'admin'
  else 'staff'
end
where i.list = 'job' and i.access_role is null;

update public.list_items set locked = true, archived_at = null
where list = 'job' and code = 'master' and not locked;

-- 4. Rules of an item (checked whoever writes) ------------------------------------
create or replace function public.list_item_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.locked and (
    new.label is distinct from old.label or new.department is distinct from old.department
    or new.access_role is distinct from old.access_role or new.archived_at is distinct from old.archived_at
    or new.locked is distinct from old.locked
  ) then
    raise exception '« % » est protégé : il ne peut pas être modifié.', old.label using errcode = '23514';
  end if;
  if new.list = 'job' then
    if new.department is null or new.access_role is null then
      raise exception 'Une fonction a un service et un accès.' using errcode = '23514';
    end if;
    if (tg_op = 'INSERT' or new.department is distinct from old.department) and not exists (
      select 1 from public.departments d
      where d.code = new.department and d.hotel_id = new.hotel_id and d.archived_at is null
    ) then
      raise exception 'Le service % n’est pas dans la liste.', new.department using errcode = '23514';
    end if;
  elsif new.access_role is not null then
    raise exception 'Seule une fonction donne un accès.' using errcode = '23514';
  end if;
  if new.access_role = 'admin' and not new.locked then
    raise exception 'Seule la fonction Administrateur donne l’accès administrateur.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists list_item_rules on public.list_items;
create trigger list_item_rules
  before insert or update on public.list_items
  for each row execute function public.list_item_rules();

-- `locked` is never written by the app
revoke insert, update on public.list_items from anon, authenticated;
grant insert (list, department, code, label, position, access_role) on public.list_items to authenticated;
grant update (department, label, position, archived_at, access_role) on public.list_items to authenticated;

-- 5. An employee is given an offered fonction of their own, open service ------------
create or replace function public.staff_job_offered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.role is distinct from old.role or new.department is distinct from old.department then
    if not exists (
      select 1 from public.list_items i
      join public.departments d on d.code = i.department and d.hotel_id = i.hotel_id
      where i.list = 'job' and i.code = new.role and i.hotel_id = new.hotel_id and i.archived_at is null
        and i.department = new.department and d.archived_at is null
    ) then
      raise exception 'La fonction % n’est pas une fonction du service %.', new.role, new.department using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists staff_job_offered on public.staff;
create trigger staff_job_offered
  before insert or update of role, department on public.staff
  for each row execute function public.staff_job_offered();

-- Check after running:
--   select code, label, department, access_role, locked from public.list_items where list = 'job' order by position;
--   select count(*) from public.list_items where list = 'job' and (department is null or access_role is null);   -- 0
--   select code, system from public.departments where system;   -- RECEPTION, TECHNICAL, HOUSEKEEPING
