-- The database's rules follow the rights the admin sets on « Droits d’accès »: each
-- list of roles becomes the capability it stood for (app_can, previous migration), so
-- a right given to a role works end to end, and one taken away is refused here too.
-- With the seeded rights every role keeps exactly what it had (checked before and
-- after: rows each role reads, per table). (select …) around app_can: once per
-- statement, not per row.
--
-- Was                                              Now
-- hours_read (absences, shift_entries,             planning.view (or one's own rows, or a chef's service)
--   work_schedule): rh gm it admin
-- hours_write: rh admin                            planning.edit (or a chef's service)
-- activity_log read: admin gm it                   audit.view
-- departments, list_items insert/update: it admin  lists.manage (list_items: or rooms.inventory, the blocks)
-- hotels update: admin                             hotel.manage
-- reclamations read: reception rh gm admin,        requests.view, or maintenance.work on TECHNICAL,
--   maintenance on TECHNICAL, housekeeping on        or housekeeping.work on HOUSEKEEPING
--   HOUSEKEEPING
-- reclamations work update: the same teams         maintenance.work / housekeeping.work, same services
-- reclamations insert: reception rh gm admin       requests.create
-- reclamations update: reception rh gm admin       requests.create, edit, acknowledge or resolve
-- reclamations delete: reception gm admin          requests.delete
-- residents read: reception rh gm admin            rooms.view
-- rooms read: reception rh gm admin maintenance    rooms.view, rooms.cleaning, maintenance.work or
--   housekeeping it                                  housekeeping.work; and it, kept as it was
-- rooms insert/delete: admin                       rooms.inventory
-- rooms update: reception rh gm admin, and         rooms.stay, headcount, cleaning or inventory
--   housekeeping (its own rule, dropped)
-- trigger: housekeeping changes only the           a role whose only room right is cleaning
--   cleaning state                                   changes only the cleaning state
-- trigger: maintenance and housekeeping change     a role that updates requests only through
--   only a request's progress                        its team's work changes only their progress
-- calendar_is_direction: admin it gm marketing     events.manage
-- calendar_layer_readable, service layer:          planning.view or events.manage
--   rh admin it gm marketing
-- calendar_layer_readable, marketing layer         marketing.view
-- reminders_insert, for someone else: direction    reminders.assign
-- create_channel: gm it admin                      channels.manage
-- move_other_problems, other_problem_names,        lists.manage
--   set_department_receives_requests: it admin
--
-- Unchanged, not a right of a role: being signed in (app_role() <> ''), one's own
-- rows, conversation membership, a photo's author, residents written by the admin only.

-- Planning -------------------------------------------------------------------
alter policy hours_read on public.absences
  using ((select public.app_can('planning.view')) or staff_id = public.app_staff_id() or public.app_chef_of(staff_id));
alter policy hours_read on public.shift_entries
  using ((select public.app_can('planning.view')) or staff_id = public.app_staff_id() or public.app_chef_of(staff_id));
alter policy hours_read on public.work_schedule
  using ((select public.app_can('planning.view')) or staff_id = public.app_staff_id() or public.app_chef_of(staff_id));

alter policy hours_write on public.absences
  using ((select public.app_can('planning.edit')) or public.app_chef_of(staff_id))
  with check ((select public.app_can('planning.edit')) or public.app_chef_of(staff_id));
alter policy hours_write on public.shift_entries
  using ((select public.app_can('planning.edit')) or public.app_chef_of(staff_id))
  with check ((select public.app_can('planning.edit')) or public.app_chef_of(staff_id));
alter policy hours_write on public.work_schedule
  using ((select public.app_can('planning.edit')) or public.app_chef_of(staff_id))
  with check ((select public.app_can('planning.edit')) or public.app_chef_of(staff_id));

-- Activity log, hotel, lists ---------------------------------------------------
alter policy platform_read_activity on public.activity_log
  using ((select public.app_can('audit.view')));

alter policy hotels_admin_update on public.hotels
  using ((select public.app_can('hotel.manage')) and id = public.app_hotel_id())
  with check ((select public.app_can('hotel.manage')) and id = public.app_hotel_id());

alter policy departments_insert on public.departments
  with check ((select public.app_can('lists.manage')) and hotel_id = public.app_hotel_id());
alter policy departments_update on public.departments
  using ((select public.app_can('lists.manage')) and hotel_id = public.app_hotel_id())
  with check ((select public.app_can('lists.manage')) and hotel_id = public.app_hotel_id());

alter policy list_items_insert on public.list_items
  with check (((select public.app_can('lists.manage')) or (select public.app_can('rooms.inventory'))) and hotel_id = public.app_hotel_id());
alter policy list_items_update on public.list_items
  using (((select public.app_can('lists.manage')) or (select public.app_can('rooms.inventory'))) and hotel_id = public.app_hotel_id())
  with check (((select public.app_can('lists.manage')) or (select public.app_can('rooms.inventory'))) and hotel_id = public.app_hotel_id());

-- Requests ---------------------------------------------------------------------
alter policy platform_read_reclamations on public.reclamations
  using (
    (select public.app_can('requests.view'))
    or ((select public.app_can('maintenance.work')) and department = 'TECHNICAL')
    or ((select public.app_can('housekeeping.work')) and department = 'HOUSEKEEPING')
  );
alter policy platform_work_reclamations on public.reclamations
  using (((select public.app_can('maintenance.work')) and department = 'TECHNICAL') or ((select public.app_can('housekeeping.work')) and department = 'HOUSEKEEPING'))
  with check (((select public.app_can('maintenance.work')) and department = 'TECHNICAL') or ((select public.app_can('housekeeping.work')) and department = 'HOUSEKEEPING'));
alter policy acct_insert_reclamations on public.reclamations
  with check ((select public.app_can('requests.create')));
alter policy acct_update_reclamations on public.reclamations
  using ((select public.app_can('requests.create')) or (select public.app_can('requests.edit')) or (select public.app_can('requests.acknowledge')) or (select public.app_can('requests.resolve')))
  with check ((select public.app_can('requests.create')) or (select public.app_can('requests.edit')) or (select public.app_can('requests.acknowledge')) or (select public.app_can('requests.resolve')));
alter policy acct_delete_reclamations on public.reclamations
  using ((select public.app_can('requests.delete')));

-- A role that updates requests only through its team's work moves their progress, nothing else
create or replace function public.team_roles_request_changes()
returns trigger
language plpgsql
as $$
declare
  workable constant text[] := array['status', 'acknowledged_at', 'resolved_at', 'assigned_staff_id', 'acknowledged_by_staff_id', 'resolved_by_staff_id'];
begin
  -- '' : the server's own key (no signed-in account): not limited here
  if public.app_role() not in ('', 'admin')
     and not (public.app_can('requests.create') or public.app_can('requests.edit') or public.app_can('requests.acknowledge') or public.app_can('requests.resolve'))
     and (to_jsonb(new) - workable) is distinct from (to_jsonb(old) - workable) then
    raise exception 'This role may only take, hand over and resolve a request';
  end if;
  return new;
end $$;

-- Rooms and guests -------------------------------------------------------------
alter policy platform_read_rooms on public.rooms
  using (
    (select public.app_can('rooms.view')) or (select public.app_can('rooms.cleaning'))
    or (select public.app_can('maintenance.work')) or (select public.app_can('housekeeping.work'))
    or public.app_role() = 'it'
  );
alter policy acct_insert_rooms on public.rooms
  with check ((select public.app_can('rooms.inventory')));
alter policy acct_delete_rooms on public.rooms
  using ((select public.app_can('rooms.inventory')));
alter policy acct_update_rooms on public.rooms
  using ((select public.app_can('rooms.stay')) or (select public.app_can('rooms.headcount')) or (select public.app_can('rooms.cleaning')) or (select public.app_can('rooms.inventory')))
  with check ((select public.app_can('rooms.stay')) or (select public.app_can('rooms.headcount')) or (select public.app_can('rooms.cleaning')) or (select public.app_can('rooms.inventory')));
-- housekeeping's own update rule: covered by rooms.cleaning above
drop policy if exists platform_housekeeping_rooms on public.rooms;

-- A role whose only room right is the cleaning state changes nothing else
create or replace function public.housekeeping_room_changes()
returns trigger
language plpgsql
as $$
begin
  if public.app_role() not in ('', 'admin')
     and not (public.app_can('rooms.stay') or public.app_can('rooms.headcount') or public.app_can('rooms.inventory'))
     and (to_jsonb(new) - 'cleaning_status') is distinct from (to_jsonb(old) - 'cleaning_status') then
    raise exception 'This role may only change a room''s cleaning state';
  end if;
  return new;
end $$;

alter policy platform_read_residents on public.residents
  using ((select public.app_can('rooms.view')));

-- Staff --------------------------------------------------------------------------
alter policy acct_write_staff on public.staff
  using ((select public.app_can('staff.manage')))
  with check ((select public.app_can('staff.manage')));

-- Calendar -------------------------------------------------------------------------
create or replace function public.calendar_is_direction()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.app_can('events.manage')
$$;

create or replace function public.calendar_layer_readable(p_layer text, p_department text, p_author bigint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_layer = 'hotel'
      or (p_layer = 'service' and (p_department = public.app_department() or public.app_can('planning.view') or public.app_can('events.manage')))
      or (p_layer = 'marketing' and public.app_can('marketing.view'))
      or (p_author is not null and p_author = public.app_staff_id())
$$;

alter policy reminders_insert on public.reminders
  with check (
    created_by_staff_id = public.app_staff_id()
    and (staff_id = public.app_staff_id() or (select public.app_can('reminders.assign')))
    and (event_id is null or public.calendar_event_visible(event_id))
  );

-- Messages and lists (functions) -----------------------------------------------------
create or replace function public.create_channel(p_name text, p_scope_role text default null, p_scope_department text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me bigint := public.app_staff_id();
  created bigint;
begin
  if me is null then raise exception 'No employee record for this account'; end if;
  if not public.app_can('channels.manage') then raise exception 'This role may not create a channel'; end if;
  insert into public.conversations (kind, name, is_public, scope_role, scope_department, created_by_staff_id)
  values ('channel', btrim(p_name), p_scope_role is null and p_scope_department is null, nullif(p_scope_role, ''), nullif(p_scope_department, ''), me)
  returning id into created;
  if p_scope_role is null and p_scope_department is null then
    insert into public.conversation_members (conversation_id, staff_id, is_owner) values (created, me, true);
  else
    perform public.sync_scoped_channel(created);
  end if;
  return created;
end $$;

create or replace function public.move_other_problems(p_item_id bigint, p_names text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  target text;
  moved integer;
begin
  if not public.app_can('lists.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select i.code into target from public.list_items i
  where i.id = p_item_id and i.list = 'problem' and i.archived_at is null and i.hotel_id = public.app_hotel_id();
  if target is null then
    raise exception 'unknown problem' using errcode = '22023';
  end if;
  update public.reclamations r set category = target, other_problem = null
  where r.hotel_id = public.app_hotel_id() and r.category = 'Other' and r.other_problem = any (p_names);
  get diagnostics moved = row_count;
  return moved;
end $$;

create or replace function public.other_problem_names(p_days integer)
returns table (other_problem text, department text, total integer, recent integer, last_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.app_can('lists.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select r.other_problem, r.department, count(*)::integer,
      (count(*) filter (where r.created_at >= now() - make_interval(days => p_days)))::integer,
      max(r.created_at)
    from public.reclamations r
    where r.hotel_id = public.app_hotel_id() and r.category = 'Other' and r.other_problem is not null
    group by r.other_problem, r.department;
end $$;

create or replace function public.set_department_receives_requests(p_code text, p_receives boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare found_it boolean;
begin
  if not public.app_can('lists.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.departments set receives_requests = p_receives, updated_at = now()
  where code = p_code and hotel_id = public.app_hotel_id();
  get diagnostics found_it = row_count;
  return found_it;
end $$;
