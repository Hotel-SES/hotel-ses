alter table public.rooms add column if not exists room_type text;
alter table public.rooms drop constraint if exists rooms_type_known;
alter table public.rooms add constraint rooms_type_known check (room_type in ('DOUBLE', 'TRIPLE', 'QUADRUPLE'));

create or replace function public.rooms_type_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.app_role() not in ('', 'admin') and not public.app_can('rooms.inventory') then
    raise exception 'This role may not change the type of a room';
  end if;
  return new;
end $$;
revoke all on function public.rooms_type_guard() from public, anon, authenticated;
drop trigger if exists rooms_type_guard on public.rooms;
create trigger rooms_type_guard before update on public.rooms
  for each row when (new.room_type is distinct from old.room_type) execute function public.rooms_type_guard();

alter table public.hotels add column if not exists floor_report_reference text not null default '';
alter table public.hotels drop constraint if exists hotels_floor_report_reference_length;
alter table public.hotels add constraint hotels_floor_report_reference_length check (char_length(floor_report_reference) <= 200);
grant update (floor_report_reference) on public.hotels to authenticated;
update public.hotels
   set floor_report_reference = E'Identification : ENG/HEB/08\nRévision : 01\nDate d’application : 07/10/13'
 where name ilike '%m_diterran%' and floor_report_reference = '';

alter table public.role_capabilities drop constraint if exists role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.service', 'rooms.inventory', 'guests.checkin', 'services.view', 'services.create', 'services.prepare', 'floor_reports.view', 'floor_reports.write', 'lost_items.return', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.report', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'reviews.report', 'maintenance.work', 'housekeeping.work', 'service.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'messages.history', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');
insert into public.role_capabilities (hotel_id, role, capability)
select h.id, v.role, v.capability
from public.hotels h, (values ('reception', 'floor_reports.view'), ('gm', 'floor_reports.view'), ('housekeeping', 'floor_reports.view'), ('housekeeping', 'floor_reports.write'), ('reception', 'lost_items.return'), ('housekeeping', 'lost_items.return')) as v (role, capability)
on conflict do nothing;

create table if not exists public.floor_reports (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id) on delete cascade,
  day date not null,
  version integer not null check (version > 0),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SIGNED')),
  content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 60000),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by_staff_id bigint references public.staff (id) on delete set null,
  signed_at timestamptz,
  signed_by_staff_id bigint references public.staff (id) on delete set null,
  signed_name text,
  constraint floor_reports_version unique (hotel_id, day, version),
  constraint floor_reports_signed check ((status = 'SIGNED') = (signed_at is not null))
);
create unique index if not exists floor_reports_one_draft on public.floor_reports (hotel_id, day) where status = 'DRAFT';
create index if not exists floor_reports_updated_by on public.floor_reports (updated_by_staff_id);
create index if not exists floor_reports_signed_by on public.floor_reports (signed_by_staff_id);

create table if not exists public.lost_items (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id) on delete cascade,
  object text not null check (object = btrim(object) and char_length(object) between 2 and 100),
  found_where text not null check (found_where = btrim(found_where) and char_length(found_where) between 2 and 120),
  left_where text not null check (left_where = btrim(left_where) and char_length(left_where) between 2 and 120),
  photo_path text unique,
  photo_type text check (photo_type in ('image/jpeg', 'image/png', 'image/webp')),
  created_at timestamptz not null default now(),
  created_by_staff_id bigint references public.staff (id) on delete set null,
  reported_on date,
  returned_at timestamptz,
  returned_to text check (returned_to = btrim(returned_to) and char_length(returned_to) between 2 and 100),
  returned_by_staff_id bigint references public.staff (id) on delete set null,
  constraint lost_items_photo check ((photo_path is null) = (photo_type is null)),
  constraint lost_items_photo_in_item check (photo_path ~ ('^lost-' || id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$')),
  constraint lost_items_returned check ((returned_at is null) = (returned_to is null))
);
create index if not exists lost_items_kept on public.lost_items (hotel_id, created_at desc) where returned_at is null;
create index if not exists lost_items_returned_on on public.lost_items (hotel_id, returned_at desc) where returned_at is not null;
create index if not exists lost_items_created_by on public.lost_items (created_by_staff_id);
create index if not exists lost_items_returned_by on public.lost_items (returned_by_staff_id);

create table if not exists public.shower_turns (
  hotel_id bigint not null references public.hotels (id) on delete cascade,
  day date not null,
  room_id bigint not null references public.rooms (id) on delete cascade,
  ends_at timestamptz not null,
  closed_at timestamptz,
  primary key (room_id, ends_at)
);
create index if not exists shower_turns_due on public.shower_turns (ends_at) where closed_at is null;
create index if not exists shower_turns_hotel_day on public.shower_turns (hotel_id, day);

alter table public.floor_reports enable row level security;
alter table public.lost_items enable row level security;
alter table public.shower_turns enable row level security;
revoke all on public.floor_reports, public.lost_items, public.shower_turns from anon, authenticated;
grant select, delete on public.floor_reports to authenticated;
grant select, delete on public.lost_items to authenticated;
grant insert (object, found_where, left_where, created_by_staff_id) on public.lost_items to authenticated;
grant update (object, found_where, left_where, photo_path, photo_type) on public.lost_items to authenticated;

drop policy if exists floor_reports_read on public.floor_reports;
create policy floor_reports_read on public.floor_reports for select to authenticated
  using (hotel_id = (select public.app_hotel_id()) and ((select public.app_can('floor_reports.write')) or (status = 'SIGNED' and (select public.app_can('floor_reports.view')))));
drop policy if exists floor_reports_drop_draft on public.floor_reports;
create policy floor_reports_drop_draft on public.floor_reports for delete to authenticated
  using (hotel_id = (select public.app_hotel_id()) and status = 'DRAFT' and (select public.app_can('floor_reports.write')));

drop policy if exists lost_items_read on public.lost_items;
create policy lost_items_read on public.lost_items for select to authenticated
  using (hotel_id = (select public.app_hotel_id()) and (select public.app_can('floor_reports.view')));
drop policy if exists lost_items_add on public.lost_items;
create policy lost_items_add on public.lost_items for insert to authenticated
  with check (hotel_id = (select public.app_hotel_id()) and (select public.app_can('floor_reports.write')) and created_by_staff_id = (select public.app_staff_id()));
drop policy if exists lost_items_edit on public.lost_items;
create policy lost_items_edit on public.lost_items for update to authenticated
  using (hotel_id = (select public.app_hotel_id()) and returned_at is null and (select public.app_can('floor_reports.write')))
  with check (hotel_id = (select public.app_hotel_id()) and returned_at is null and (select public.app_can('floor_reports.write')));
drop policy if exists lost_items_remove on public.lost_items;
create policy lost_items_remove on public.lost_items for delete to authenticated
  using (hotel_id = (select public.app_hotel_id()) and returned_at is null and reported_on is null and (select public.app_can('floor_reports.write')));

create or replace function public.save_floor_report(p_day date, p_content jsonb, p_seen timestamptz, p_sign boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  hotel constant bigint := public.app_hotel_id();
  me constant bigint := public.app_staff_id();
  draft public.floor_reports;
begin
  if not public.app_can('floor_reports.write') then
    raise exception 'This role may not write the floor report';
  end if;
  if p_day is distinct from (now() at time zone 'Africa/Tunis')::date then
    return jsonb_build_object('result', 'day_over');
  end if;
  perform 1 from public.hotels where id = hotel for update;
  select * into draft from public.floor_reports where hotel_id = hotel and day = p_day and status = 'DRAFT';
  if draft.updated_at is distinct from p_seen then
    return jsonb_build_object('result', 'changed');
  end if;

  if draft.id is null then
    insert into public.floor_reports (hotel_id, day, version, content, updated_by_staff_id)
    values (hotel, p_day, 1 + coalesce((select max(version) from public.floor_reports where hotel_id = hotel and day = p_day), 0), p_content - 'objects', me)
    returning * into draft;
  else
    update public.floor_reports set content = p_content - 'objects', updated_at = clock_timestamp(), updated_by_staff_id = me
     where id = draft.id returning * into draft;
  end if;

  if p_sign then
    update public.lost_items set reported_on = p_day where hotel_id = hotel and reported_on is null and returned_at is null;
    update public.floor_reports
       set status = 'SIGNED', signed_at = clock_timestamp(), signed_by_staff_id = me,
           signed_name = (select full_name from public.staff where id = me),
           content = content || jsonb_build_object('objects', coalesce((
             select jsonb_agg(jsonb_build_object('id', i.id, 'object', i.object, 'found', i.found_where, 'left', i.left_where) order by i.id)
               from public.lost_items i where i.hotel_id = hotel and i.reported_on = p_day), '[]'::jsonb))
     where id = draft.id returning * into draft;
    delete from public.shower_turns where hotel_id = hotel and day = p_day and closed_at is null;
    insert into public.shower_turns (hotel_id, day, room_id, ends_at)
    select hotel, p_day, r.id, (p_day + (s.turn ->> 'to')::time) at time zone 'Africa/Tunis'
      from jsonb_array_elements(coalesce(p_content -> 'showers', '[]'::jsonb)) as s (turn)
      join public.rooms r on r.hotel_id = hotel and r.room_number = s.turn ->> 'shower'
     where (p_day + (s.turn ->> 'to')::time) at time zone 'Africa/Tunis' > now()
    on conflict do nothing;
  end if;
  return jsonb_build_object('result', 'ok', 'id', draft.id, 'version', draft.version, 'updated_at', draft.updated_at);
end $$;
revoke all on function public.save_floor_report(date, jsonb, timestamptz, boolean) from public, anon;
grant execute on function public.save_floor_report(date, jsonb, timestamptz, boolean) to authenticated;

create or replace function public.close_shower_turns()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  closed integer;
begin
  with due as (
    update public.shower_turns set closed_at = now() where closed_at is null and ends_at <= now() returning room_id
  ), dirtied as (
    update public.rooms r set cleaning_status = 'DIRTY'
      from (select distinct room_id from due) d
     where r.id = d.room_id and not r.is_occupied and r.cleaning_status = 'CLEAN'
    returning r.id
  )
  select count(*) into closed from dirtied;
  return closed;
end $$;
revoke all on function public.close_shower_turns() from public, anon, authenticated;
select cron.schedule('close-shower-turns', '* * * * *', 'select public.close_shower_turns()');

create or replace function public.return_lost_item(p_id bigint, p_to text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.app_can('lost_items.return') then
    raise exception 'This role may not return a lost item';
  end if;
  update public.lost_items set returned_at = now(), returned_to = btrim(p_to), returned_by_staff_id = public.app_staff_id()
   where id = p_id and hotel_id = public.app_hotel_id() and returned_at is null;
  return found;
end $$;
revoke all on function public.return_lost_item(bigint, text) from public, anon;
grant execute on function public.return_lost_item(bigint, text) to authenticated;

create or replace function public.keep_lost_item(p_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.app_can('lost_items.return') then
    raise exception 'This role may not take back a lost item';
  end if;
  update public.lost_items set returned_at = null, returned_to = null, returned_by_staff_id = null
   where id = p_id and hotel_id = public.app_hotel_id() and returned_at is not null;
  return found;
end $$;
revoke all on function public.keep_lost_item(bigint) from public, anon;
grant execute on function public.keep_lost_item(bigint) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['floor_reports', 'lost_items'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
