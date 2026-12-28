alter table public.list_items drop constraint if exists list_items_list_check;
alter table public.list_items add constraint list_items_list_check check (list in ('problem', 'job', 'block'));

insert into public.list_items (hotel_id, list, department, code, label, position)
select r.hotel_id, 'block', null, r.block, replace(r.block, 'BLOCK_', 'Bloc '),
  (10 * row_number() over (partition by r.hotel_id order by r.block))::integer
from (select distinct hotel_id, block from public.rooms) r
on conflict on constraint list_items_code_unique do nothing;

do $$
declare c record;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.rooms'::regclass and con.contype = 'c'
      and (pg_get_constraintdef(con.oid) like '%floor%' or pg_get_constraintdef(con.oid) like '%BLOCK_%')
      and con.conname not in ('rooms_floor_range', 'rooms_number_length')
  loop
    execute format('alter table public.rooms drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.rooms drop constraint if exists rooms_floor_range;
alter table public.rooms add constraint rooms_floor_range check (floor between -5 and 200);
alter table public.rooms drop constraint if exists rooms_number_length;
alter table public.rooms add constraint rooms_number_length check (char_length(btrim(room_number)) between 1 and 10);

create or replace function public.room_block_offered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.block is distinct from old.block then
    if not exists (
      select 1 from public.list_items i
      where i.list = 'block' and i.code = new.block and i.hotel_id = new.hotel_id and i.archived_at is null
    ) then
      raise exception 'Le bloc % n’est pas dans la liste.', new.block using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists rooms_block_offered on public.rooms;
create trigger rooms_block_offered
  before insert or update of block on public.rooms
  for each row execute function public.room_block_offered();

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'hotels' and column_name = 'room_sides_by_parity'
  ) then
    alter table public.hotels add column room_sides_by_parity boolean not null default false;
    update public.hotels set room_sides_by_parity = true;
  end if;
end $$;

drop policy if exists hotels_admin_update on public.hotels;
create policy hotels_admin_update on public.hotels for update to authenticated
  using (public.app_role() = 'admin' and id = public.app_hotel_id())
  with check (public.app_role() = 'admin' and id = public.app_hotel_id());
revoke insert, update, delete on public.hotels from anon, authenticated;
grant update (room_sides_by_parity) on public.hotels to authenticated;

