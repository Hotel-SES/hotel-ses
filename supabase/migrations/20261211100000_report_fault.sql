-- « Défaut constaté »: whoever holds requests.report (housekeeping by default) reports a fault
-- found in a room to the technical service. Only that: a new, open request of the service
-- technique, nobody on it, in their own name. They see what they reported (to add its photos),
-- nothing else of that service. Re-runnable.

alter table public.role_capabilities drop constraint if exists role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.inventory', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.report', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'maintenance.work', 'housekeeping.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'messages.history', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');

insert into public.role_capabilities (hotel_id, role, capability)
select h.id, v.role, 'requests.report'
from public.hotels h, (values ('housekeeping')) as v (role)
on conflict do nothing;

alter policy acct_insert_reclamations on public.reclamations
  with check (
    (select public.app_can('requests.create'))
    or ((select public.app_can('requests.report'))
        and department = 'TECHNICAL' and status = 'OPEN' and assigned_staff_id is null
        and acknowledged_at is null and resolved_at is null
        and created_by_staff_id = (select public.app_staff_id()))
  );

alter policy platform_read_reclamations on public.reclamations
  using (
    (select public.app_can('requests.view'))
    or ((select public.app_can('maintenance.work')) and department = 'TECHNICAL')
    or ((select public.app_can('housekeeping.work')) and department = 'HOUSEKEEPING')
    or ((select public.app_can('requests.report')) and created_by_staff_id = (select public.app_staff_id()))
  );

-- Check after running:
--   select capability from role_capabilities where role = 'housekeeping' and capability = 'requests.report';   -- 1 row
