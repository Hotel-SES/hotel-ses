-- One chef per service, and a work page for every service that receives requests.
-- Re-runnable.

-- 1. One chef per service: naming one replaces the previous; a chef who changes service stops being chef.
create or replace function public.staff_one_chef()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.department is distinct from old.department and old.is_supervisor and new.is_supervisor then
    new.is_supervisor := false;
  end if;
  if new.is_supervisor and (tg_op = 'INSERT' or not old.is_supervisor) then
    update public.staff set is_supervisor = false
     where hotel_id = new.hotel_id and department = new.department and is_supervisor and id <> new.id;
  end if;
  return new;
end $$;
revoke all on function public.staff_one_chef() from public, anon, authenticated;

drop trigger if exists staff_one_chef on public.staff;
create trigger staff_one_chef
  before insert or update of is_supervisor, department on public.staff
  for each row execute function public.staff_one_chef();

create unique index if not exists staff_one_chef_per_service on public.staff (hotel_id, department) where is_supervisor;

-- 2. service.work: the requests of one's own service, when it receives some and has no page or role of its own.
alter table public.role_capabilities drop constraint role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.inventory', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.report', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'maintenance.work', 'housekeeping.work', 'service.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'messages.history', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');
insert into public.role_capabilities (hotel_id, role, capability)
select h.id, 'staff', 'service.work' from public.hotels h
on conflict do nothing;

create or replace function public.app_work_department()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.department
    from public.staff s
    join public.departments d on d.code = s.department and d.hotel_id = s.hotel_id
   where s.user_id = auth.uid() and s.is_active
     and d.receives_requests and d.archived_at is null
     and d.code not in ('RECEPTION', 'TECHNICAL', 'HOUSEKEEPING')
     and public.app_can('service.work')
$$;
revoke all on function public.app_work_department() from public, anon;
grant execute on function public.app_work_department() to authenticated, service_role;

alter policy platform_read_reclamations on public.reclamations
  using (
    (select public.app_can('requests.view'))
    or ((select public.app_can('maintenance.work')) and department = 'TECHNICAL')
    or ((select public.app_can('housekeeping.work')) and department = 'HOUSEKEEPING')
    or department = (select public.app_work_department())
    or ((select public.app_can('requests.report')) and created_by_staff_id = (select public.app_staff_id()))
  );
alter policy platform_work_reclamations on public.reclamations
  using (
    ((select public.app_can('maintenance.work')) and department = 'TECHNICAL')
    or ((select public.app_can('housekeeping.work')) and department = 'HOUSEKEEPING')
    or department = (select public.app_work_department())
  )
  with check (
    ((select public.app_can('maintenance.work')) and department = 'TECHNICAL')
    or ((select public.app_can('housekeeping.work')) and department = 'HOUSEKEEPING')
    or department = (select public.app_work_department())
  );
alter policy platform_read_rooms on public.rooms
  using (
    (select public.app_can('rooms.view')) or (select public.app_can('rooms.cleaning'))
    or (select public.app_can('maintenance.work')) or (select public.app_can('housekeeping.work'))
    or (select public.app_work_department()) is not null
    or public.app_role() = 'it'
  );

-- 3. An overdue alert opens the chef's page, whatever the service.
create or replace function public.escalate_overdue_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_heads bigint[];
  v_direction bigint[];
  v_to bigint[];
  v_level smallint;
  v_body text;
  n integer := 0;
begin
  for r in
    select q.id, q.hotel_id, q.department, q.category, q.other_problem, q.escalation_level, q.sla_deadline, rm.room_number
      from public.reclamations q
      left join public.rooms rm on rm.id = q.room_id
     where q.status <> 'RESOLVED'
       and ((q.escalation_level = 0 and q.sla_deadline <= now())
         or (q.escalation_level = 1 and q.sla_deadline + interval '1 hour' <= now()))
     for update of q skip locked
  loop
    select array_agg(s.id) into v_heads from public.staff s
     where s.hotel_id = r.hotel_id and s.is_active and s.is_supervisor and s.department = r.department;
    select array_agg(s.id) into v_direction from public.staff s
     where s.hotel_id = r.hotel_id and s.is_active and s.app_role = 'gm';

    if r.escalation_level = 0 and v_heads is not null then
      v_to := v_heads;
      v_level := 1;
    else
      v_to := v_direction;
      v_level := 2;
    end if;

    v_body := coalesce('Chambre ' || r.room_number, 'Demande') || ' · ' || case
      when r.category = 'Other' then 'Autre' || coalesce(' · ' || r.other_problem, '')
      else coalesce((select li.label from public.list_items li where li.hotel_id = r.hotel_id and li.list = 'problem' and li.code = r.category limit 1), r.category)
    end;

    if v_to is not null then
      insert into public.notifications (hotel_id, staff_id, kind, title, body, link)
      select r.hotel_id, t, 'request.overdue',
             case when r.escalation_level = 0 then 'Demande en retard' else 'Demande toujours en retard' end,
             v_body,
             -- a head of service opens their team page; the direction, the request
             case when v_level = 1 and r.department = 'TECHNICAL' then '/maintenance'
                  when v_level = 1 and r.department = 'HOUSEKEEPING' then '/housekeeping'
                  when v_level = 1 and r.department <> 'RECEPTION' then '/service'
                  else '/requests/' || r.id end
        from unnest(v_to) t;
    end if;

    update public.reclamations set escalation_level = v_level, escalated_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.escalate_overdue_requests() from public, anon, authenticated;
