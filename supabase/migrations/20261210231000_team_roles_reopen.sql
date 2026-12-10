-- A head of service reopens a request of their service (« Rouvrir »): the reopen
-- columns join what a team role may change on a request. Same rule otherwise as before.
-- Re-runnable.

create or replace function public.team_roles_request_changes()
returns trigger
language plpgsql
as $$
declare
  workable constant text[] := array['status', 'acknowledged_at', 'resolved_at', 'assigned_staff_id', 'acknowledged_by_staff_id', 'resolved_by_staff_id', 'reopened_at', 'reopened_by_staff_id'];
begin
  -- '' : the server's own key (no signed-in account): not limited here
  if public.app_role() not in ('', 'admin')
     and not (public.app_can('requests.create') or public.app_can('requests.edit') or public.app_can('requests.acknowledge') or public.app_can('requests.resolve'))
     and (to_jsonb(new) - workable) is distinct from (to_jsonb(old) - workable) then
    raise exception 'This role may only take, hand over and resolve a request';
  end if;
  return new;
end $$;

-- Check after running:
--   select prosrc like '%reopened_at%' from pg_proc where proname = 'team_roles_request_changes';   -- true
