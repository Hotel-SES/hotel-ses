-- =====================================================================
-- MIGRATION: team workspaces (Maintenance and Gouvernance)
--
-- Two access roles for the people who do the work, each on its own service:
--   maintenance  -> requests of the service TECHNICAL
--   housekeeping -> requests of the service HOUSEKEEPING, and the rooms' cleaning state
--
-- They may take a request in charge, hand it to a colleague of the team and resolve
-- it; nothing else about a request or a room. The rules below hold whatever screen
-- or tool is used. Only adds; re-runnable.
-- =====================================================================

-- 1. Requests of their own service ------------------------------------------
drop policy if exists platform_work_reclamations on public.reclamations;
create policy platform_work_reclamations on public.reclamations for update to authenticated
  using (
    (public.app_role() = 'maintenance' and department = 'TECHNICAL')
    or (public.app_role() = 'housekeeping' and department = 'HOUSEKEEPING')
  )
  with check (
    (public.app_role() = 'maintenance' and department = 'TECHNICAL')
    or (public.app_role() = 'housekeeping' and department = 'HOUSEKEEPING')
  );

-- Only the fields of taking, handing over and resolving. Written as "everything
-- else must be unchanged", so a column added later is protected without a change here.
create or replace function public.team_roles_request_changes()
returns trigger
language plpgsql
as $$
declare
  workable constant text[] := array['status', 'acknowledged_at', 'resolved_at', 'assigned_staff_id', 'acknowledged_by_staff_id', 'resolved_by_staff_id'];
begin
  if public.app_role() in ('maintenance', 'housekeeping')
     and (to_jsonb(new) - workable) is distinct from (to_jsonb(old) - workable) then
    raise exception 'This role may only take, hand over and resolve a request';
  end if;
  return new;
end $$;

drop trigger if exists team_roles_request_changes on public.reclamations;
create trigger team_roles_request_changes
  before update on public.reclamations
  for each row execute function public.team_roles_request_changes();

-- 2. Rooms: housekeeping moves the cleaning state, nothing else ---------------
drop policy if exists platform_housekeeping_rooms on public.rooms;
create policy platform_housekeeping_rooms on public.rooms for update to authenticated
  using (public.app_role() = 'housekeeping')
  with check (public.app_role() = 'housekeeping');

create or replace function public.housekeeping_room_changes()
returns trigger
language plpgsql
as $$
begin
  if public.app_role() = 'housekeeping'
     and (to_jsonb(new) - 'cleaning_status') is distinct from (to_jsonb(old) - 'cleaning_status') then
    raise exception 'This role may only change a room''s cleaning state';
  end if;
  return new;
end $$;

drop trigger if exists housekeeping_room_changes on public.rooms;
create trigger housekeeping_room_changes
  before update on public.rooms
  for each row execute function public.housekeeping_room_changes();
