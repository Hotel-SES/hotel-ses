-- Access rights the admin can change: what each access role may do, one row per
-- (role, capability) the role has. Read by the app on every request
-- (lib/server/session.ts getRights) and by the database's own rules (app_can, used by
-- the next migration). Seeded from the app's defaults (lib/permissions.ts RULES), so
-- nothing changes the day it ships. The admin has every capability and is never
-- stored. Everyone signed in to the hotel reads the table (the app builds its menus
-- from it); only the admin writes it (« Droits d’accès », app/access-actions.ts).
-- Only adds: nothing existing changes.

create table if not exists public.role_capabilities (
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id) on delete cascade,
  role text not null check (role in ('reception', 'rh', 'gm', 'maintenance', 'housekeeping', 'staff', 'it', 'marketing')),
  -- the capabilities of lib/permissions.ts; access.manage stays the admin's alone
  capability text not null check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.inventory', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'maintenance.work', 'housekeeping.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage'),
  primary key (hotel_id, role, capability)
);

alter table public.role_capabilities enable row level security;

drop policy if exists role_capabilities_read on public.role_capabilities;
create policy role_capabilities_read on public.role_capabilities for select to authenticated
  using (public.app_role() <> '' and hotel_id = public.app_hotel_id());

drop policy if exists role_capabilities_admin_write on public.role_capabilities;
create policy role_capabilities_admin_write on public.role_capabilities for all to authenticated
  using (public.app_role() = 'admin' and hotel_id = public.app_hotel_id())
  with check (public.app_role() = 'admin' and hotel_id = public.app_hotel_id());

-- The defaults (lib/permissions.ts RULES; lib/permissions.test.ts checks they match)
insert into public.role_capabilities (hotel_id, role, capability)
select h.id, v.role, v.capability
from public.hotels h,
(values
    ('reception', 'dashboard.view'),
    ('reception', 'analytics.view'),
    ('reception', 'rooms.view'),
    ('reception', 'rooms.stay'),
    ('reception', 'rooms.headcount'),
    ('reception', 'rooms.cleaning'),
    ('reception', 'requests.view'),
    ('reception', 'requests.create'),
    ('reception', 'requests.dispatch'),
    ('reception', 'requests.acknowledge'),
    ('reception', 'requests.resolve'),
    ('reception', 'requests.edit'),
    ('reception', 'requests.delete'),
    ('reception', 'calendar.view'),
    ('reception', 'messages.use'),
    ('rh', 'analytics.view'),
    ('rh', 'analytics.staff'),
    ('rh', 'rooms.view'),
    ('rh', 'rooms.cleaning'),
    ('rh', 'requests.view'),
    ('rh', 'requests.create'),
    ('rh', 'calendar.view'),
    ('rh', 'planning.view'),
    ('rh', 'planning.edit'),
    ('rh', 'messages.use'),
    ('rh', 'staff.manage'),
    ('gm', 'dashboard.view'),
    ('gm', 'analytics.view'),
    ('gm', 'analytics.rooms'),
    ('gm', 'rooms.view'),
    ('gm', 'rooms.cleaning'),
    ('gm', 'requests.view'),
    ('gm', 'requests.create'),
    ('gm', 'requests.resolve'),
    ('gm', 'requests.edit'),
    ('gm', 'requests.delete'),
    ('gm', 'calendar.view'),
    ('gm', 'reminders.assign'),
    ('gm', 'events.manage'),
    ('gm', 'marketing.view'),
    ('gm', 'planning.view'),
    ('gm', 'messages.use'),
    ('gm', 'channels.manage'),
    ('gm', 'access.view'),
    ('gm', 'audit.view'),
    ('maintenance', 'maintenance.work'),
    ('maintenance', 'calendar.view'),
    ('maintenance', 'messages.use'),
    ('housekeeping', 'rooms.cleaning'),
    ('housekeeping', 'housekeeping.work'),
    ('housekeeping', 'calendar.view'),
    ('housekeeping', 'messages.use'),
    ('staff', 'calendar.view'),
    ('staff', 'messages.use'),
    ('it', 'calendar.view'),
    ('it', 'reminders.assign'),
    ('it', 'events.manage'),
    ('it', 'marketing.view'),
    ('it', 'planning.view'),
    ('it', 'messages.use'),
    ('it', 'channels.manage'),
    ('it', 'accounts.manage'),
    ('it', 'access.view'),
    ('it', 'audit.view'),
    ('it', 'lists.manage'),
    ('marketing', 'calendar.view'),
    ('marketing', 'reminders.assign'),
    ('marketing', 'events.manage'),
    ('marketing', 'marketing.view'),
    ('marketing', 'messages.use')
) as v (role, capability)
on conflict do nothing;

-- Whether the signed-in account may do something: the admin always; anyone else when
-- their role has the capability in their hotel. For the rules of the tables, as
-- (select public.app_can('…')): evaluated once per statement, not per row.
create or replace function public.app_can(p_capability text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.app_role() = 'admin'
      or exists (
        select 1 from public.role_capabilities rc
        where rc.hotel_id = public.app_hotel_id() and rc.role = public.app_role() and rc.capability = p_capability
      )
$$;
revoke all on function public.app_can(text) from public;
grant execute on function public.app_can(text) to authenticated, service_role;

-- Check after running:
--   select role, count(*) from public.role_capabilities group by role order by role;  -- 70 rows in all
