-- Overdue requests: a deadline that follows the priority, and an escalation when it passes.
--   * resolve within: Urgente 15 min, Haute 1 h, Normale 4 h (lib/tickets.ts RESOLVE_WITHIN_MINUTES);
--     counted from creation, from a reopen, or again when the priority changes;
--   * once past it, the head of the service is alerted (the direction when the service has none);
--     one hour later, the direction. Each level once (escalation_level, escalated_at);
--   * the alerts are notifications (the bell, live) and phone alerts (push_outbox).
-- Re-runnable.

alter table public.reclamations add column if not exists escalation_level smallint not null default 0;
alter table public.reclamations add column if not exists escalated_at timestamptz;

create or replace function public.request_resolve_within(p_priority text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_priority when 'EMERGENCY' then interval '15 minutes' when 'HIGH' then interval '1 hour' else interval '4 hours' end;
$$;

-- Open requests get the new deadlines; those already late count as escalated (no burst of old
-- alerts). Done without the trigger below, which keeps both as they are.
drop trigger if exists with_deadline on public.reclamations;
update public.reclamations
   set sla_deadline = coalesce(reopened_at, created_at) + public.request_resolve_within(priority)
 where status <> 'RESOLVED';
update public.reclamations
   set escalation_level = 2, escalated_at = now()
 where status <> 'RESOLVED' and sla_deadline <= now() and escalation_level < 2;

-- The deadline and the escalation are the database's: whatever a client sends for them is ignored.
create or replace function public.request_deadline()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.sla_deadline := coalesce(new.created_at, now()) + public.request_resolve_within(new.priority);
    new.escalation_level := 0;
    new.escalated_at := null;
    return new;
  end if;
  if old.status = 'RESOLVED' and new.status <> 'RESOLVED' then
    new.sla_deadline := now() + public.request_resolve_within(new.priority);
    new.escalation_level := 0;
    new.escalated_at := null;
  elsif new.priority is distinct from old.priority then
    new.sla_deadline := coalesce(new.reopened_at, new.created_at) + public.request_resolve_within(new.priority);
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

-- Named to run after team_roles_request_changes (triggers fire in name order): the columns it
-- sets are not a team member's change.
drop trigger if exists with_deadline on public.reclamations;
create trigger with_deadline before insert or update on public.reclamations
  for each row execute function public.request_deadline();

alter table public.reclamations alter column sla_deadline set default null;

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
                  else '/requests/' || r.id end
        from unnest(v_to) t;
    end if;

    update public.reclamations set escalation_level = v_level, escalated_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.escalate_overdue_requests() from public, anon, authenticated;

-- Overdue alerts also go to the phone, one per request (the others as 20261210170000).
create or replace function public.notification_to_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from new_rows where kind in ('reminder', 'event.soon', 'request.overdue')) then
    return null;
  end if;
  insert into public.push_outbox (staff_id, title, body, link, tag)
  select n.staff_id, n.title, n.body, n.link,
         case when n.kind = 'request.overdue' then n.kind || ':' || n.id else n.kind || ':' || coalesce(n.link, '') end
    from new_rows n
   where n.kind in ('reminder', 'event.soon', 'request.overdue');
  return null;
end $$;

select cron.schedule('escalate-overdue-requests', '* * * * *', 'select public.escalate_overdue_requests()');

-- Check after running:
--   select priority, sla_deadline - created_at from reclamations where status <> 'RESOLVED' and reopened_at is null;  -- 4 h / 1 h / 15 min
--   select jobname from cron.job where jobname = 'escalate-overdue-requests';                                         -- 1 row
