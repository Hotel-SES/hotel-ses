-- Rooms out of service, réclamations noted from a guest review, and accounts HR has yet to approve.

-- 1. A room out of service: since when, and why. No arrival until it is back.
alter table public.rooms
  add column if not exists out_of_service_at timestamptz,
  add column if not exists out_of_service_reason text;
alter table public.rooms drop constraint if exists rooms_out_of_service_reason;
alter table public.rooms add constraint rooms_out_of_service_reason check (
  (out_of_service_at is null and out_of_service_reason is null)
  or (out_of_service_at is not null and out_of_service_reason is not null and char_length(btrim(out_of_service_reason)) between 2 and 120)
);

-- 2. Where a request comes from. A guest review rarely gives the room: only then may it be missing.
alter table public.reclamations
  add column if not exists source text;
alter table public.reclamations drop constraint if exists reclamations_source_check;
alter table public.reclamations add constraint reclamations_source_check check (source = 'review');
alter table public.reclamations alter column room_id drop not null;
alter table public.reclamations drop constraint if exists reclamations_room_known;
alter table public.reclamations add constraint reclamations_room_known check (room_id is not null or source is not distinct from 'review');

-- 3. An account added by a chef: closed until HR approves it.
alter table public.staff
  add column if not exists approval_requested_at timestamptz;
alter table public.staff drop constraint if exists staff_approval_pending;
alter table public.staff add constraint staff_approval_pending check (approval_requested_at is null or not is_active);

-- 4. The two rights
alter table public.role_capabilities drop constraint if exists role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.service', 'rooms.inventory', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.report', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'reviews.report', 'maintenance.work', 'housekeeping.work', 'service.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'messages.history', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');
insert into public.role_capabilities (hotel_id, role, capability)
select h.id, v.role, v.capability
from public.hotels h, (values ('housekeeping', 'rooms.service'), ('gm', 'rooms.service'), ('marketing', 'reviews.report')) as v (role, capability)
on conflict do nothing;

-- 5. Rooms: who changes what
alter policy acct_update_rooms on public.rooms
  using ((select public.app_can('rooms.stay')) or (select public.app_can('rooms.headcount')) or (select public.app_can('rooms.cleaning')) or (select public.app_can('rooms.service')) or (select public.app_can('rooms.inventory')))
  with check ((select public.app_can('rooms.stay')) or (select public.app_can('rooms.headcount')) or (select public.app_can('rooms.cleaning')) or (select public.app_can('rooms.service')) or (select public.app_can('rooms.inventory')));

create or replace function public.housekeeping_room_changes()
returns trigger
language plpgsql
as $$
declare
  service constant text[] := array['out_of_service_at', 'out_of_service_reason'];
begin
  if new.is_occupied and not old.is_occupied and new.out_of_service_at is not null then
    raise exception 'A room out of service takes no arrival' using errcode = '23514';
  end if;
  -- '' : the server's own key (no signed-in account): not limited here
  if public.app_role() not in ('', 'admin') then
    if (new.out_of_service_at, new.out_of_service_reason) is distinct from (old.out_of_service_at, old.out_of_service_reason)
       and not public.app_can('rooms.service') then
      raise exception 'This role may not put a room out of service or back';
    end if;
    if not (public.app_can('rooms.stay') or public.app_can('rooms.headcount') or public.app_can('rooms.inventory'))
       and (to_jsonb(new) - 'cleaning_status' - service) is distinct from (to_jsonb(old) - 'cleaning_status' - service) then
      raise exception 'This role may only change a room''s cleaning state or service';
    end if;
  end if;
  return new;
end $$;

-- 6. Requests: reviews.report notes a réclamation from a review, and follows those
alter policy acct_insert_reclamations on public.reclamations with check (
  (select public.app_can('requests.create'))
  or (
    (select public.app_can('requests.report'))
    and department = 'TECHNICAL'
    and status = 'OPEN'
    and complaint_id is null
    and source is null
    and assigned_staff_id is null
    and acknowledged_at is null
    and resolved_at is null
    and created_by_staff_id = (select public.app_staff_id())
  )
  or (
    (select public.app_can('reviews.report'))
    and source = 'review'
    and department not in ('TECHNICAL', 'HOUSEKEEPING')
    and status = 'OPEN'
    and complaint_id is null
    and assigned_staff_id is null
    and acknowledged_at is null
    and resolved_at is null
    and created_by_staff_id = (select public.app_staff_id())
  )
);
alter policy platform_read_reclamations on public.reclamations
  using (
    (select public.app_can('requests.view'))
    or ((select public.app_can('maintenance.work')) and department = 'TECHNICAL')
    or ((select public.app_can('housekeeping.work')) and department = 'HOUSEKEEPING')
    or department = (select public.app_work_department())
    or ((select public.app_can('requests.report')) and created_by_staff_id = (select public.app_staff_id()))
    or ((select public.app_can('reviews.report')) and source = 'review')
  );
-- it names the rooms of those réclamations
alter policy platform_read_rooms on public.rooms
  using (
    (select public.app_can('rooms.view')) or (select public.app_can('rooms.cleaning')) or (select public.app_can('rooms.service'))
    or (select public.app_can('maintenance.work')) or (select public.app_can('housekeeping.work'))
    or (select public.app_can('reviews.report'))
    or (select public.app_work_department()) is not null
    or public.app_role() = 'it'
  );
