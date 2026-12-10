-- « Rouvrir »: a resolved request whose problem came back goes back to « À prendre »
-- instead of a new request being made. Its timeline keeps that it was reopened:
--   * reclamations.reopened_at / reopened_by_staff_id (the last time);
--   * a request resolved more than 7 days ago cannot be reopened (trigger): a new
--     request is made instead. The server's own key is held to it too.
-- Only adds; re-runnable.

alter table public.reclamations
  add column if not exists reopened_at timestamptz,
  add column if not exists reopened_by_staff_id bigint references public.staff(id) on delete set null;

create or replace function public.reclamation_reopen_window()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'RESOLVED' and new.status <> 'RESOLVED'
     and old.resolved_at < now() - interval '7 days' then
    raise exception 'Résolue il y a plus de 7 jours : créez une nouvelle demande.' using errcode = '23514';
  end if;
  return new;
end
$$;

drop trigger if exists reclamation_reopen_window on public.reclamations;
create trigger reclamation_reopen_window
  before update of status on public.reclamations
  for each row execute function public.reclamation_reopen_window();

-- Check after running:
--   select count(*) from public.reclamations where reopened_at is not null;   -- 0
