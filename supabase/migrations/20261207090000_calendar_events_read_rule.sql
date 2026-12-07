-- =====================================================================
-- MIGRATION: an event can be created (read rule on the row itself)
--
-- Since 20261204200000 every « Ajouter l'événement » failed with « Votre rôle ne
-- permet pas d'ajouter un événement ici », for every role (reproduced 2026-12-07 as the
-- admin, in a rolled-back transaction: 42501 at `insert … returning id`).
--
-- Why: `returning` makes Postgres check the read rule on the new row. That rule called
-- calendar_event_visible(id), which looks the event up again by id; a stable function
-- reads the snapshot taken before the insert, so the new row was not there, the rule
-- said no, and the insert was refused.
--
-- Fix: the read rule decides from the row's own columns (hotel, layer, service,
-- author) and its people, never by looking the event up again. The author always sees
-- their event. calendar_event_visible() says the same and stays for the people and
-- alerts tables, which are written by later statements and do find the event.
-- Only replaces a rule and a function; re-runnable.
-- =====================================================================

drop policy if exists calendar_events_read on public.calendar_events;
create policy calendar_events_read on public.calendar_events for select to authenticated
  using (
    hotel_id = public.app_hotel_id()
    and (
      layer = 'hotel'
      or (layer = 'service' and (department = public.app_department() or public.app_role() in ('gm', 'rh', 'admin')))
      or created_by_staff_id = public.app_staff_id()
      or exists (select 1 from public.calendar_event_people p where p.event_id = calendar_events.id and p.staff_id = public.app_staff_id())
    )
  );

create or replace function public.calendar_event_visible(p_event bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.calendar_events e
     where e.id = p_event
       and e.hotel_id = public.app_hotel_id()
       and (
         e.layer = 'hotel'
         or (e.layer = 'service' and (e.department = public.app_department() or public.app_role() in ('gm', 'rh', 'admin')))
         or e.created_by_staff_id = public.app_staff_id()
         or exists (select 1 from public.calendar_event_people p where p.event_id = e.id and p.staff_id = public.app_staff_id())
       )
  )
$$;
