-- What was done to resolve a request, written by whoever marks it resolved. Shown in the
-- service's « Historique » and on the request. Only adds.
alter table public.reclamations add column if not exists resolution_note text;
alter table public.reclamations drop constraint if exists reclamations_resolution_note_length;
alter table public.reclamations add constraint reclamations_resolution_note_length
  check (resolution_note is null or char_length(btrim(resolution_note)) between 1 and 500);

-- A service's resolved requests, newest first.
create index if not exists reclamations_history_idx on public.reclamations (department, resolved_at desc) where status = 'RESOLVED';

create or replace function public.team_roles_request_changes()
returns trigger
language plpgsql
as $$
declare
  workable constant text[] := array['status', 'acknowledged_at', 'resolved_at', 'assigned_staff_id', 'acknowledged_by_staff_id', 'resolved_by_staff_id', 'resolution_note', 'reopened_at', 'reopened_by_staff_id'];
begin
  -- '' : the server's own key (no signed-in account): not limited here
  if public.app_role() not in ('', 'admin')
     and not (public.app_can('requests.create') or public.app_can('requests.edit') or public.app_can('requests.acknowledge') or public.app_can('requests.resolve'))
     and (to_jsonb(new) - workable) is distinct from (to_jsonb(old) - workable) then
    raise exception 'This role may only take, hand over and resolve a request';
  end if;
  return new;
end $$;
