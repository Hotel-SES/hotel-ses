-- « Annuler » after a resolve gives the request back its deadline and its alerts as they
-- were; only a real reopen (« Rouvrir », which sets reopened_at) starts a new one.
create or replace function public.request_deadline()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if tg_op = 'INSERT' then
    new.sla_deadline := coalesce(new.created_at, now()) + public.request_resolve_within(new.priority);
    new.escalation_level := 0;
    new.escalated_at := null;
    return new;
  end if;
  if old.status = 'RESOLVED' and new.status <> 'RESOLVED' and new.reopened_at is distinct from old.reopened_at then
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

-- Open requests whose deadline an undo had pushed back: the right one again. Those already
-- past it were alerted at the time, so nobody is alerted twice.
alter table public.reclamations disable trigger with_deadline;
with moved as (
  select id, coalesce(reopened_at, created_at) + public.request_resolve_within(priority) as deadline
    from public.reclamations
   where status <> 'RESOLVED'
     and sla_deadline > coalesce(reopened_at, created_at) + public.request_resolve_within(priority) + interval '1 minute'
)
update public.reclamations r
   set sla_deadline = m.deadline,
       escalation_level = case when m.deadline + interval '1 hour' <= now() then 2 when m.deadline <= now() then 1 else 0 end,
       escalated_at = case when m.deadline <= now() then now() end
  from moved m
 where r.id = m.id;
alter table public.reclamations enable trigger with_deadline;
