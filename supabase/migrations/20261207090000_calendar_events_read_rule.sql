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
