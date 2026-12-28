-- Réclamation, intervention, demande: the kind of a request follows from its service (lib/request-kinds.ts).
-- An intervention can be made from a client's réclamation: it keeps which one.
alter table public.reclamations
  add column if not exists complaint_id bigint references public.reclamations(id) on delete set null;
create index if not exists reclamations_complaint_id_idx on public.reclamations (complaint_id) where complaint_id is not null;

create or replace function public.request_complaint_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.complaint_id is null then
    return new;
  end if;
  -- moved to another service, it is no longer the intervention of that réclamation
  if new.department <> 'TECHNICAL' then
    new.complaint_id := null;
    return new;
  end if;
  if (tg_op = 'INSERT' or new.complaint_id is distinct from old.complaint_id) and not exists (
    select 1 from public.reclamations c
     where c.id = new.complaint_id and c.hotel_id = new.hotel_id and c.room_id = new.room_id
       and c.department not in ('TECHNICAL', 'HOUSEKEEPING')
  ) then
    raise exception 'An intervention is linked to a réclamation of the same room' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.request_complaint_check() from public, anon, authenticated;

drop trigger if exists request_complaint_check on public.reclamations;
create trigger request_complaint_check before insert or update of complaint_id, department on public.reclamations
  for each row execute function public.request_complaint_check();

-- requests.report alone sends an intervention, without a link to a réclamation it cannot read
alter policy acct_insert_reclamations on public.reclamations with check (
  (select public.app_can('requests.create'))
  or (
    (select public.app_can('requests.report'))
    and department = 'TECHNICAL'
    and status = 'OPEN'
    and complaint_id is null
    and assigned_staff_id is null
    and acknowledged_at is null
    and resolved_at is null
    and created_by_staff_id = (select public.app_staff_id())
  )
);

-- a client complains about a breakdown: the réclamation has a name for it
insert into public.list_items (hotel_id, list, department, code, label, position)
select h.id, 'problem', 'RECEPTION', 'BrokenEquipment', 'Équipement en panne dans la chambre', 5
from public.hotels h
where not exists (
  select 1 from public.list_items i
  where i.hotel_id = h.id and i.list = 'problem' and i.department = 'RECEPTION' and lower(btrim(i.label)) = 'équipement en panne dans la chambre'
)
on conflict on constraint list_items_code_unique do nothing;

-- the alerts name the kind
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
  v_kind text;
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
end $$;
