alter table public.hotels add column if not exists checkin_code text;
alter table public.hotels drop constraint if exists hotels_checkin_code_shape;
alter table public.hotels add constraint hotels_checkin_code_shape check (checkin_code ~ '^[a-z0-9]{20}$');
create unique index if not exists hotels_checkin_code on public.hotels (checkin_code);
grant update (checkin_code) on public.hotels to authenticated;

create table if not exists public.guest_checkins (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id) on delete cascade,
  party_id uuid not null default gen_random_uuid(),
  is_lead boolean not null default true,
  code text check (code ~ '^[A-HJ-NP-Z2-9]{4}$'),
  status text not null default 'WAITING' check (status in ('WAITING', 'CHECKED_IN', 'DISMISSED')),
  source text not null default 'guest' check (source in ('guest', 'reception')),
  language text not null default 'fr' check (language in ('fr', 'en', 'ar', 'de', 'it', 'ru')),
  last_name text not null check (char_length(btrim(last_name)) between 1 and 80),
  first_name text not null check (char_length(btrim(first_name)) between 1 and 80),
  birth_date date not null check (birth_date >= '1900-01-01'),
  nationality text not null check (nationality ~ '^[A-Z]{2}$'),
  document_type text not null check (document_type in ('PASSPORT', 'ID_CARD', 'RESIDENCE_PERMIT')),
  document_number text not null check (document_number ~ '^[A-Z0-9]{4,30}$'),
  phone text check (phone ~ '^\+?[0-9 ().-]{6,30}$'),
  home_address text check (char_length(home_address) between 3 and 200),
  signature text check (char_length(signature) between 10 and 20000 and signature ~ '^(M[0-9]{1,3} [0-9]{1,3}(L[0-9]{1,3} [0-9]{1,3})+)+$'),
  consent_version smallint,
  departure_date date,
  child_count smallint not null default 0 check (child_count between 0 and 9),
  created_at timestamptz not null default now(),
  room_id bigint references public.rooms (id) on delete set null,
  resident_id bigint references public.residents (id) on delete set null,
  checked_in_at timestamptz,
  checked_in_by_staff_id bigint references public.staff (id) on delete set null,
  constraint guest_checkins_online_signed check (source <> 'guest' or not is_lead or (signature is not null and consent_version is not null and home_address is not null)),
  constraint guest_checkins_confirmed check ((status = 'CHECKED_IN') = (checked_in_at is not null))
);
create index if not exists guest_checkins_status on public.guest_checkins (hotel_id, status, created_at);
create index if not exists guest_checkins_party on public.guest_checkins (party_id);
create index if not exists guest_checkins_document on public.guest_checkins (hotel_id, nationality, document_type, document_number);
create index if not exists guest_checkins_resident on public.guest_checkins (resident_id);
create index if not exists guest_checkins_room on public.guest_checkins (room_id);
create index if not exists guest_checkins_staff on public.guest_checkins (checked_in_by_staff_id);

alter table public.role_capabilities drop constraint if exists role_capabilities_capability_check;
alter table public.role_capabilities add constraint role_capabilities_capability_check check (capability in (
    'dashboard.view', 'analytics.view', 'analytics.rooms', 'analytics.staff', 'rooms.view', 'rooms.stay', 'rooms.headcount', 'rooms.cleaning', 'rooms.service', 'rooms.inventory', 'guests.checkin', 'hotel.manage', 'requests.view', 'requests.create', 'requests.dispatch', 'requests.report', 'requests.acknowledge', 'requests.resolve', 'requests.edit', 'requests.delete', 'reviews.report', 'maintenance.work', 'housekeeping.work', 'service.work', 'calendar.view', 'reminders.assign', 'events.manage', 'marketing.view', 'planning.view', 'planning.edit', 'messages.use', 'messages.history', 'groups.manage', 'channels.manage', 'staff.manage', 'accounts.manage', 'access.view', 'access.manage', 'audit.view', 'lists.manage'
  ) and capability <> 'access.manage');
insert into public.role_capabilities (hotel_id, role, capability)
select h.id, 'reception', 'guests.checkin' from public.hotels h
on conflict do nothing;

alter table public.guest_checkins enable row level security;
revoke all on public.guest_checkins from anon, authenticated;
grant select on public.guest_checkins to authenticated;
grant insert (source, last_name, first_name, birth_date, nationality, document_type, document_number, phone, home_address, departure_date, child_count) on public.guest_checkins to authenticated;
grant update (last_name, first_name, birth_date, nationality, document_type, document_number, phone, home_address, departure_date, child_count) on public.guest_checkins to authenticated;

drop policy if exists guest_checkins_read on public.guest_checkins;
create policy guest_checkins_read on public.guest_checkins for select to authenticated
  using ((select public.app_can('guests.checkin')) and hotel_id = (select public.app_hotel_id()));
drop policy if exists guest_checkins_add on public.guest_checkins;
create policy guest_checkins_add on public.guest_checkins for insert to authenticated
  with check ((select public.app_can('guests.checkin')) and hotel_id = (select public.app_hotel_id()) and source = 'reception' and status = 'WAITING');
drop policy if exists guest_checkins_correct on public.guest_checkins;
create policy guest_checkins_correct on public.guest_checkins for update to authenticated
  using ((select public.app_can('guests.checkin')) and hotel_id = (select public.app_hotel_id()) and status <> 'DISMISSED')
  with check ((select public.app_can('guests.checkin')) and hotel_id = (select public.app_hotel_id()));

create or replace function public.submit_guest_checkin(p_code text, p_people jsonb, p_language text, p_signature text, p_consent_version int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  hotel bigint;
  party constant uuid := gen_random_uuid();
  short text;
  people int;
begin
  select id into hotel from public.hotels where checkin_code = p_code for update;
  if hotel is null then
    return jsonb_build_object('state', 'closed');
  end if;
  people := jsonb_array_length(p_people);
  if people not between 1 and 9 then
    raise exception 'A guest form holds 1 to 9 people' using errcode = '23514';
  end if;
  if (select count(*) from public.guest_checkins where hotel_id = hotel and source = 'guest' and is_lead and created_at > now() - interval '5 minutes') >= 60
     or (select count(*) from public.guest_checkins where hotel_id = hotel and source = 'guest' and is_lead and status = 'WAITING') >= 400 then
    return jsonb_build_object('state', 'busy');
  end if;
  loop
    select string_agg(substr(letters, 1 + floor(random() * 32)::int, 1), '') into short from generate_series(1, 4);
    exit when not exists (select 1 from public.guest_checkins where hotel_id = hotel and code = short and status = 'WAITING');
  end loop;
  insert into public.guest_checkins (
    hotel_id, party_id, is_lead, code, language, last_name, first_name, birth_date, nationality, document_type, document_number,
    phone, home_address, signature, consent_version, departure_date, child_count
  )
  select
    hotel, party, n = 1, short, p_language, person ->> 'last_name', person ->> 'first_name', (person ->> 'birth_date')::date,
    person ->> 'nationality', person ->> 'document_type', person ->> 'document_number',
    person ->> 'phone', person ->> 'home_address',
    case when n = 1 then p_signature end, case when n = 1 then p_consent_version end,
    (person ->> 'departure_date')::date, case when n = 1 then coalesce((person ->> 'child_count')::smallint, 0) else 0 end
  from jsonb_array_elements(p_people) with ordinality as t (person, n)
  order by n;
  return jsonb_build_object('state', 'received', 'code', short);
end $$;
revoke all on function public.submit_guest_checkin(text, jsonb, text, text, int) from public, anon, authenticated;
grant execute on function public.submit_guest_checkin(text, jsonb, text, text, int) to service_role;

create or replace function public.check_in_guests(p_ids bigint[], p_room bigint, p_join boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  hotel constant bigint := public.app_hotel_id();
  room public.rooms;
  stay bigint;
  adults int;
  children int;
begin
  if not (public.app_can('guests.checkin') and public.app_can('rooms.stay')) then
    raise exception 'This role may not check guests in';
  end if;
  select * into room from public.rooms where id = p_room and hotel_id = hotel for update;
  if room.id is null then
    return 'room_gone';
  end if;
  if room.out_of_service_at is not null and not room.is_occupied then
    return 'room_out';
  end if;
  if room.is_occupied <> p_join then
    return 'room_changed';
  end if;

  perform 1 from public.guest_checkins where id = any (p_ids) and hotel_id = hotel and status = 'WAITING' order by id for update;
  select count(*), coalesce(sum(child_count), 0) into adults, children
  from public.guest_checkins where id = any (p_ids) and hotel_id = hotel and status = 'WAITING';
  if adults = 0 or adults <> cardinality(p_ids) then
    return 'guests_changed';
  end if;

  update public.rooms set
    is_occupied = true,
    adult_count = least(9, case when p_join then adult_count else 0 end + adults),
    child_count = least(9, case when p_join then child_count else 0 end + children)
  where id = p_room;

  select id into stay from public.residents where room_id = p_room and status = 'ACTIVE' order by id desc limit 1;
  if stay is null then
    insert into public.residents (hotel_id, room_id, check_in_date, status) values (hotel, p_room, now(), 'ACTIVE') returning id into stay;
  end if;

  update public.guest_checkins set
    status = 'CHECKED_IN',
    room_id = p_room,
    resident_id = stay,
    checked_in_at = now(),
    checked_in_by_staff_id = public.app_staff_id()
  where id = any (p_ids);
  return 'done';
end $$;
revoke all on function public.check_in_guests(bigint[], bigint, boolean) from public, anon;
grant execute on function public.check_in_guests(bigint[], bigint, boolean) to authenticated;

create or replace function public.set_guest_checkin_dismissed(p_ids bigint[], p_dismissed boolean)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed int;
begin
  if not public.app_can('guests.checkin') then
    raise exception 'This role may not dismiss a guest form';
  end if;
  update public.guest_checkins set status = case when p_dismissed then 'DISMISSED' else 'WAITING' end
  where id = any (p_ids) and hotel_id = public.app_hotel_id() and status = case when p_dismissed then 'WAITING' else 'DISMISSED' end;
  get diagnostics changed = row_count;
  return changed;
end $$;
revoke all on function public.set_guest_checkin_dismissed(bigint[], boolean) from public, anon;
grant execute on function public.set_guest_checkin_dismissed(bigint[], boolean) to authenticated;

create or replace function public.purge_guest_checkins()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.guest_checkins g
  where (g.status in ('WAITING', 'DISMISSED') and g.created_at < now() - interval '2 days')
     or (g.status = 'CHECKED_IN' and g.checked_in_at < now() - interval '6 months' and not exists (
       select 1 from public.residents r
       where r.id = g.resident_id and (r.status = 'ACTIVE' or r.check_out_date > now() - interval '6 months')
     ));
$$;
revoke all on function public.purge_guest_checkins() from public, anon, authenticated;
select cron.schedule('purge-guest-checkins', '17 3 * * *', 'select public.purge_guest_checkins()');

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'guest_checkins') then
    alter publication supabase_realtime add table public.guest_checkins;
  end if;
end $$;
