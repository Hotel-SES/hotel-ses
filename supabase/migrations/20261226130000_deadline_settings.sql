-- The deadlines of requests are the hotel's (Configuration › Délais), no longer written in
-- request_resolve_within: one time per priority, one per problem when it needs its own, and
-- how long after the deadline the direction is alerted. Same times as before to start with.
-- A new time applies from the next creation, reopen, or change of priority or problem:
-- open requests keep the deadline they have.

alter table public.hotels
  add column if not exists deadline_emergency integer not null default 15,
  add column if not exists deadline_high integer not null default 60,
  add column if not exists deadline_standard integer not null default 240,
  add column if not exists deadline_direction integer not null default 60;
alter table public.hotels drop constraint if exists hotels_deadlines_check;
alter table public.hotels add constraint hotels_deadlines_check check (
  deadline_emergency >= 5 and deadline_emergency <= deadline_high and deadline_high <= deadline_standard
  and deadline_standard <= 10080 and deadline_direction between 5 and 10080
);

-- minutes; null: the time of the priority
alter table public.list_items add column if not exists resolve_minutes integer;
alter table public.list_items drop constraint if exists list_items_resolve_minutes_check;
alter table public.list_items add constraint list_items_resolve_minutes_check
  check (resolve_minutes is null or (list = 'problem' and resolve_minutes between 5 and 10080));

grant update (resolve_minutes) on public.list_items to authenticated;

-- A problem's own time stands in for « Normale ». A higher priority never gives more time than it.
create or replace function public.request_resolve_within(p_hotel bigint, p_category text, p_priority text)
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select make_interval(mins => case p_priority
           when 'EMERGENCY' then least(h.deadline_emergency, own.minutes)
           when 'HIGH' then least(h.deadline_high, own.minutes)
           else coalesce(own.minutes, h.deadline_standard)
         end)
    from public.hotels h
    left join lateral (
      select li.resolve_minutes as minutes from public.list_items li
       where li.hotel_id = h.id and li.list = 'problem' and li.code = p_category
    ) own on true
   where h.id = p_hotel;
$$;
revoke all on function public.request_resolve_within(bigint, text, text) from public, anon, authenticated;

-- security definer: whoever writes a request may not call the function above
create or replace function public.request_deadline()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.sla_deadline := coalesce(new.created_at, now()) + public.request_resolve_within(new.hotel_id, new.category, new.priority);
    new.escalation_level := 0;
    new.escalated_at := null;
    return new;
  end if;
  if old.status = 'RESOLVED' and new.status <> 'RESOLVED' and new.reopened_at is distinct from old.reopened_at then
    new.sla_deadline := now() + public.request_resolve_within(new.hotel_id, new.category, new.priority);
    new.escalation_level := 0;
    new.escalated_at := null;
  elsif new.priority is distinct from old.priority or new.category is distinct from old.category then
    new.sla_deadline := coalesce(new.reopened_at, new.created_at) + public.request_resolve_within(new.hotel_id, new.category, new.priority);
    new.escalation_level := case when new.sla_deadline > now() then 0 else old.escalation_level end;
    new.escalated_at := case when new.sla_deadline > now() then null else old.escalated_at end;
  else
    new.sla_deadline := old.sla_deadline;
    -- '' : the database's own job (no signed-in account) moves the escalation on
    if public.app_role() <> '' then
      new.escalation_level := old.escalation_level;
      new.escalated_at := old.escalated_at;
    end if;
  end if;
  return new;
end $$;
drop function if exists public.request_resolve_within(text);

-- Changes one of the hotel's times, if it is still what the person saw. The hotel's row is
-- the admin's (hotel.manage); its times also belong to whoever manages the lists.
create or replace function public.set_hotel_deadline(p_which text, p_minutes integer, p_seen integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.app_can('lists.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_which is null or p_which not in ('emergency', 'high', 'standard', 'direction') then
    raise exception 'unknown deadline %', p_which using errcode = '22023';
  end if;
  update public.hotels h
     set deadline_emergency = case when p_which = 'emergency' then p_minutes else h.deadline_emergency end,
         deadline_high = case when p_which = 'high' then p_minutes else h.deadline_high end,
         deadline_standard = case when p_which = 'standard' then p_minutes else h.deadline_standard end,
         deadline_direction = case when p_which = 'direction' then p_minutes else h.deadline_direction end
   where h.id = public.app_hotel_id()
     and p_seen = case p_which when 'emergency' then h.deadline_emergency when 'high' then h.deadline_high when 'standard' then h.deadline_standard else h.deadline_direction end;
  return found;
end $$;
revoke all on function public.set_hotel_deadline(text, integer, integer) from public, anon;
grant execute on function public.set_hotel_deadline(text, integer, integer) to authenticated;

-- As before (20261224150000), the direction's alert after the hotel's time instead of one hour.
CREATE OR REPLACE FUNCTION public.escalate_overdue_requests()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  v_heads bigint[];
  v_direction bigint[];
  v_to bigint[];
  v_level smallint;
  v_body text;
  v_kind text;
  n integer := 0;
begin
  for r in
    select q.id, q.hotel_id, q.department, q.category, q.other_problem, q.escalation_level, q.sla_deadline, rm.room_number
      from public.reclamations q
      join public.hotels h on h.id = q.hotel_id
      left join public.rooms rm on rm.id = q.room_id
     where q.status <> 'RESOLVED'
       and ((q.escalation_level = 0 and q.sla_deadline <= now())
         or (q.escalation_level = 1 and q.sla_deadline + make_interval(mins => h.deadline_direction) <= now()))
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

    v_kind := case r.department when 'TECHNICAL' then 'Intervention' when 'HOUSEKEEPING' then 'Demande' else 'Réclamation' end;
    v_body := coalesce('Chambre ' || r.room_number, v_kind) || ' · ' || case
      when r.category = 'Other' then 'Autre' || coalesce(' · ' || r.other_problem, '')
      else coalesce((select li.label from public.list_items li where li.hotel_id = r.hotel_id and li.list = 'problem' and li.code = r.category limit 1), r.category)
    end;

    if v_to is not null then
      insert into public.notifications (hotel_id, staff_id, kind, title, body, link)
      select r.hotel_id, t, 'request.overdue',
             case when r.escalation_level = 0 then v_kind || ' en retard' else v_kind || ' toujours en retard' end,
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
end $function$;
revoke all on function public.escalate_overdue_requests() from public, anon, authenticated;
