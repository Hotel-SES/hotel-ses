create table if not exists public.room_moves (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id) on delete cascade,
  from_room_id bigint not null references public.rooms (id) on delete cascade,
  to_room_id bigint not null references public.rooms (id) on delete cascade,
  resident_id bigint references public.residents (id) on delete set null,
  cause text not null check (cause = btrim(cause) and char_length(cause) between 3 and 300),
  was_used boolean not null,
  moved_at timestamptz not null default now(),
  moved_by_staff_id bigint references public.staff (id) on delete set null,
  closed_at timestamptz,
  constraint room_moves_two_rooms check (from_room_id <> to_room_id)
);
create index if not exists room_moves_day on public.room_moves (hotel_id, moved_at);
create index if not exists room_moves_open on public.room_moves (from_room_id) where closed_at is null;
create index if not exists room_moves_from on public.room_moves (from_room_id);
create index if not exists room_moves_to on public.room_moves (to_room_id);
create index if not exists room_moves_resident on public.room_moves (resident_id);
create index if not exists room_moves_staff on public.room_moves (moved_by_staff_id);

alter table public.room_moves enable row level security;
revoke all on public.room_moves from anon, authenticated;
grant select on public.room_moves to authenticated;
drop policy if exists room_moves_read on public.room_moves;
create policy room_moves_read on public.room_moves for select to authenticated
  using (((select public.app_can('rooms.view')) or (select public.app_can('housekeeping.work'))) and hotel_id = (select public.app_hotel_id()));

create or replace function public.record_stay()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_occupied then
    insert into public.residents (hotel_id, room_id, check_in_date, status)
    select new.hotel_id, new.id, now(), 'ACTIVE'
     where not exists (select 1 from public.residents r where r.room_id = new.id and r.status = 'ACTIVE');
    update public.room_moves set closed_at = now() where from_room_id = new.id and closed_at is null;
  else
    update public.residents
       set check_out_date = now(), status = 'CHECKED_OUT'
     where room_id = new.id and status = 'ACTIVE';
  end if;
  return null;
end $$;
revoke all on function public.record_stay() from public, anon, authenticated;

create or replace function public.move_guests(p_from bigint, p_to bigint, p_cause text, p_used boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  hotel constant bigint := public.app_hotel_id();
  old_room public.rooms;
  new_room public.rooms;
  stay bigint;
begin
  if not public.app_can('rooms.stay') then
    raise exception 'This role may not move guests to another room';
  end if;
  perform 1 from public.rooms where id in (p_from, p_to) and hotel_id = hotel order by id for update;
  select * into old_room from public.rooms where id = p_from and hotel_id = hotel;
  select * into new_room from public.rooms where id = p_to and hotel_id = hotel;
  if old_room.id is null or new_room.id is null then
    return 'room_gone';
  end if;
  if not old_room.is_occupied then
    return 'from_free';
  end if;
  if new_room.is_occupied then
    return 'to_occupied';
  end if;
  if new_room.out_of_service_at is not null then
    return 'to_out';
  end if;

  select id into stay from public.residents where room_id = p_from and status = 'ACTIVE' order by id desc limit 1;
  update public.guest_checkins g set room_id = p_to
    from public.residents r
   where r.id = g.resident_id and r.room_id = p_from and r.status = 'ACTIVE';
  update public.residents set room_id = p_to where room_id = p_from and status = 'ACTIVE';

  update public.rooms set is_occupied = true, adult_count = old_room.adult_count, child_count = old_room.child_count where id = p_to;
  update public.rooms set is_occupied = false, cleaning_status = case when p_used then 'DIRTY' else cleaning_status end where id = p_from;

  insert into public.room_moves (hotel_id, from_room_id, to_room_id, resident_id, cause, was_used, moved_by_staff_id, closed_at)
  values (hotel, p_from, p_to, stay, btrim(p_cause), p_used, public.app_staff_id(), case when p_used then null else now() end);
  return 'done';
end $$;
revoke all on function public.move_guests(bigint, bigint, text, boolean) from public, anon;
grant execute on function public.move_guests(bigint, bigint, text, boolean) to authenticated;
