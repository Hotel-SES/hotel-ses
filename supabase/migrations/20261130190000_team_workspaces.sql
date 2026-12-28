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
