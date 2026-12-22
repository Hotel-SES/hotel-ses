-- Undoes 20261222100000_guest_reviews.sql: reviews are read and answered on the sites
-- themselves, reached by links in marketing's menu (lib/routes.ts REVIEW_LINKS).

do $$
begin
  if exists (select 1 from public.guest_reviews) then
    raise exception 'guest_reviews is not empty';
  end if;
end $$;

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

alter table public.reclamations drop column review_id;
drop table public.guest_reviews;
drop function public.guest_reviews_touch();

delete from public.role_capabilities where capability in ('reviews.view', 'reviews.manage');
alter table public.role_capabilities drop constraint role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.inventory', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.report', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'maintenance.work', 'housekeeping.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'messages.history', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');
