-- =====================================================================
-- MIGRATION: the hotel's building is data, not code
--
--   list_items, list = 'block'   the blocks (wings, buildings) rooms belong to, named and
--                                ordered on « Listes »; rooms.block keeps the code
--   rooms.floor                  any floor from -5 to 200 (0: ground floor, below 0:
--                                basements); no longer only 1, 2 or 3
--   rooms.block                  any block of the list still offered (trigger); no
--                                longer only BLOCK_A or BLOCK_B
--   hotels.room_sides_by_parity  the plan splits each corridor into odd and even numbers
--                                (this hotel: yes); set by the admin on « Parc des chambres »
--
-- Until now floors 1 to 3 and blocks A and B were fixed by check constraints and in the
-- app's code. Existing rooms keep their floor and block codes: nothing moves.
-- Only adds or loosens; re-runnable.
-- =====================================================================

-- 1. Blocks become a list -------------------------------------------------------
alter table public.list_items drop constraint if exists list_items_list_check;
alter table public.list_items add constraint list_items_list_check check (list in ('problem', 'job', 'block'));

insert into public.list_items (hotel_id, list, department, code, label, position)
select r.hotel_id, 'block', null, r.block, replace(r.block, 'BLOCK_', 'Bloc '),
  (10 * row_number() over (partition by r.hotel_id order by r.block))::integer
from (select distinct hotel_id, block from public.rooms) r
on conflict on constraint list_items_code_unique do nothing;

-- 2. Rooms: any floor, any block of the list --------------------------------------
do $$
declare c record;
begin
  -- the original checks (floor in (1, 2, 3), block in ('BLOCK_A', 'BLOCK_B')), whatever their names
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

-- 3. How the plan shows a corridor ---------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'hotels' and column_name = 'room_sides_by_parity'
  ) then
    alter table public.hotels add column room_sides_by_parity boolean not null default false;
    -- this hotel: odd numbers on the left of each corridor, even on the right
    update public.hotels set room_sides_by_parity = true;
  end if;
end $$;

-- the admin changes their own hotel's settings; only the columns granted here
drop policy if exists hotels_admin_update on public.hotels;
create policy hotels_admin_update on public.hotels for update to authenticated
  using (public.app_role() = 'admin' and id = public.app_hotel_id())
  with check (public.app_role() = 'admin' and id = public.app_hotel_id());
revoke insert, update, delete on public.hotels from anon, authenticated;
grant update (room_sides_by_parity) on public.hotels to authenticated;

-- Check after running:
--   select code, label from public.list_items where list = 'block' order by position;   -- BLOCK_A, BLOCK_B
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.rooms'::regclass and contype = 'c';
--   select name, room_sides_by_parity from public.hotels;   -- true
