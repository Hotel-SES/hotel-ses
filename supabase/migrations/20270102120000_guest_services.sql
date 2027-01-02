alter table public.list_items drop constraint if exists list_items_list_check;
alter table public.list_items add constraint list_items_list_check check (list in ('problem', 'job', 'block', 'channel', 'guest_service'));

insert into public.list_items (hotel_id, list, department, code, label, position)
select h.id, 'guest_service', null, s.code, s.label, s.position
  from public.hotels h
  cross join (values ('decoration-florale', 'Décoration florale', 10),
                     ('anniversaire-de-mariage', 'Anniversaire de mariage', 20),
                     ('accueil-vip', 'Accueil VIP', 30),
                     ('lune-de-miel', 'Lune de miel', 40),
                     ('anniversaire', 'Anniversaire', 50),
                     ('demande-en-mariage', 'Demande en mariage', 60),
                     ('decoration-romantique', 'Décoration romantique', 70),
                     ('corbeille-de-fruits', 'Corbeille de fruits', 80),
                     ('gateau', 'Gâteau', 90),
                     ('boisson-en-chambre', 'Boisson en chambre', 100),
                     ('accueil-bebe', 'Accueil bébé', 110),
                     ('accueil-enfant', 'Accueil enfant', 120),
                     ('petit-dejeuner-en-chambre', 'Petit-déjeuner en chambre', 130),
                     ('autre-service', 'Autre', 140)) as s (code, label, position)
on conflict on constraint list_items_code_unique do nothing;

alter table public.role_capabilities drop constraint if exists role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.service', 'rooms.inventory', 'guests.checkin', 'services.view', 'services.create', 'services.prepare', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.report', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'reviews.report', 'maintenance.work', 'housekeeping.work', 'service.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'messages.history', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');
insert into public.role_capabilities (hotel_id, role, capability)
select h.id, v.role, v.capability
from public.hotels h, (values ('reception', 'services.view'), ('reception', 'services.create'), ('housekeeping', 'services.view'), ('housekeeping', 'services.prepare'), ('gm', 'services.view')) as v (role, capability)
on conflict do nothing;

create table if not exists public.guest_services (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id) on delete cascade,
  room_id bigint not null references public.rooms (id) on delete cascade,
  resident_id bigint references public.residents (id) on delete set null,
  type text not null,
  guest_level text not null default 'STANDARD' check (guest_level in ('STANDARD', 'VIP', 'TOP_VIP')),
  note text not null check (note = btrim(note) and char_length(note) between 3 and 500),
  due_at timestamptz not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'DONE', 'CANCELLED')),
  created_at timestamptz not null default now(),
  created_by_staff_id bigint references public.staff (id) on delete set null,
  closed_at timestamptz,
  closed_by_staff_id bigint references public.staff (id) on delete set null,
  done_note text check (done_note = btrim(done_note) and char_length(done_note) between 1 and 500),
  constraint guest_services_closed check ((status = 'OPEN') = (closed_at is null))
);
create index if not exists guest_services_open on public.guest_services (hotel_id, due_at) where status = 'OPEN';
create index if not exists guest_services_done on public.guest_services (hotel_id, closed_at desc) where status = 'DONE';
create index if not exists guest_services_room on public.guest_services (room_id);
create index if not exists guest_services_resident on public.guest_services (resident_id);
create index if not exists guest_services_created_by on public.guest_services (created_by_staff_id);
create index if not exists guest_services_closed_by on public.guest_services (closed_by_staff_id);

create table if not exists public.guest_service_photos (
  id bigint generated always as identity primary key,
  service_id bigint not null references public.guest_services (id) on delete cascade,
  path text not null unique check (path ~ '^service-[0-9]+/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_by_staff_id bigint references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint guest_service_photos_path_in_service check (split_part(path, '/', 1) = 'service-' || service_id::text)
);
create index if not exists guest_service_photos_service on public.guest_service_photos (service_id);
create index if not exists guest_service_photos_staff on public.guest_service_photos (created_by_staff_id);

alter table public.guest_services enable row level security;
alter table public.guest_service_photos enable row level security;
revoke all on public.guest_services, public.guest_service_photos from anon, authenticated;
grant select on public.guest_services to authenticated;
grant insert (room_id, type, guest_level, note, due_at, created_by_staff_id) on public.guest_services to authenticated;
grant update (room_id, type, guest_level, note, due_at) on public.guest_services to authenticated;
grant select, delete on public.guest_service_photos to authenticated;
grant insert (service_id, path, mime_type, size_bytes, created_by_staff_id) on public.guest_service_photos to authenticated;

drop policy if exists guest_services_read on public.guest_services;
create policy guest_services_read on public.guest_services for select to authenticated
  using ((select public.app_can('services.view')) and hotel_id = (select public.app_hotel_id()));
drop policy if exists guest_services_add on public.guest_services;
create policy guest_services_add on public.guest_services for insert to authenticated
  with check ((select public.app_can('services.create')) and hotel_id = (select public.app_hotel_id()) and status = 'OPEN' and created_by_staff_id = (select public.app_staff_id()));
drop policy if exists guest_services_edit on public.guest_services;
create policy guest_services_edit on public.guest_services for update to authenticated
  using ((select public.app_can('services.create')) and hotel_id = (select public.app_hotel_id()) and status = 'OPEN')
  with check ((select public.app_can('services.create')) and hotel_id = (select public.app_hotel_id()));

drop policy if exists guest_service_photos_read on public.guest_service_photos;
create policy guest_service_photos_read on public.guest_service_photos for select to authenticated
  using (exists (select 1 from public.guest_services s where s.id = service_id));
drop policy if exists guest_service_photos_add on public.guest_service_photos;
create policy guest_service_photos_add on public.guest_service_photos for insert to authenticated
  with check (
    (select public.app_can('services.prepare'))
    and created_by_staff_id = (select public.app_staff_id())
    and exists (select 1 from public.guest_services s where s.id = service_id and s.status = 'OPEN')
  );
drop policy if exists guest_service_photos_remove on public.guest_service_photos;
create policy guest_service_photos_remove on public.guest_service_photos for delete to authenticated
  using (
    (select public.app_can('services.prepare'))
    and exists (select 1 from public.guest_services s where s.id = service_id and s.status = 'OPEN')
  );

create or replace function public.guest_services_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.type is distinct from old.type) and not exists (
    select 1 from public.list_items i where i.list = 'guest_service' and i.code = new.type and i.hotel_id = new.hotel_id and i.archived_at is null
  ) then
    raise exception 'Ce service n’existe pas ou est archivé.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' or new.room_id is distinct from old.room_id then
    if not exists (select 1 from public.rooms r where r.id = new.room_id and r.hotel_id = new.hotel_id) then
      raise exception 'Cette chambre n’existe pas.' using errcode = '23514';
    end if;
    new.resident_id := (select r.id from public.residents r where r.room_id = new.room_id and r.status = 'ACTIVE' order by r.id desc limit 1);
  end if;
  return new;
end $$;
revoke all on function public.guest_services_guard() from public, anon, authenticated;
drop trigger if exists guest_services_guard on public.guest_services;
create trigger guest_services_guard before insert or update on public.guest_services
  for each row execute function public.guest_services_guard();

create or replace function public.guest_service_photos_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.guest_services where id = new.service_id for update;
  if (select count(*) from public.guest_service_photos where service_id = new.service_id) >= 6 then
    raise exception 'Six photos au plus par service.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function public.guest_service_photos_limit() from public, anon, authenticated;
drop trigger if exists guest_service_photos_limit on public.guest_service_photos;
create trigger guest_service_photos_limit before insert on public.guest_service_photos
  for each row execute function public.guest_service_photos_limit();

create or replace function public.guest_services_follow_stay()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.guest_services set resident_id = new.id where room_id = new.room_id and resident_id is null and status = 'OPEN';
  else
    update public.guest_services set room_id = new.room_id where resident_id = new.id and status = 'OPEN';
  end if;
  return null;
end $$;
revoke all on function public.guest_services_follow_stay() from public, anon, authenticated;
drop trigger if exists guest_services_join_stay on public.residents;
create trigger guest_services_join_stay after insert on public.residents
  for each row when (new.status = 'ACTIVE') execute function public.guest_services_follow_stay();
drop trigger if exists guest_services_follow_stay on public.residents;
create trigger guest_services_follow_stay after update of room_id on public.residents
  for each row when (new.status = 'ACTIVE' and new.room_id is distinct from old.room_id) execute function public.guest_services_follow_stay();

create or replace function public.close_guest_service(p_id bigint, p_done boolean, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  service public.guest_services;
begin
  if p_done is null or not public.app_can(case when p_done then 'services.prepare' else 'services.create' end) then
    raise exception 'This role may not close a guest service';
  end if;
  select * into service from public.guest_services where id = p_id and hotel_id = public.app_hotel_id() for update;
  if service.id is null then
    return 'gone';
  end if;
  if service.status <> 'OPEN' then
    return lower(service.status);
  end if;
  if p_done and not exists (select 1 from public.guest_service_photos where service_id = p_id) then
    return 'no_photo';
  end if;
  update public.guest_services
     set status = case when p_done then 'DONE' else 'CANCELLED' end,
         closed_at = now(), closed_by_staff_id = public.app_staff_id(),
         done_note = case when p_done then nullif(btrim(p_note), '') end
   where id = p_id;
  return 'ok';
end $$;
revoke all on function public.close_guest_service(bigint, boolean, text) from public, anon;
grant execute on function public.close_guest_service(bigint, boolean, text) to authenticated;

create or replace function public.reopen_guest_service(p_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.app_can('services.prepare') or public.app_can('services.create')) then
    raise exception 'This role may not reopen a guest service';
  end if;
  update public.guest_services
     set status = 'OPEN', closed_at = null, closed_by_staff_id = null, done_note = null
   where id = p_id and hotel_id = public.app_hotel_id() and status = 'DONE';
  return found;
end $$;
revoke all on function public.reopen_guest_service(bigint) from public, anon;
grant execute on function public.reopen_guest_service(bigint) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['guest_services', 'guest_service_photos'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
