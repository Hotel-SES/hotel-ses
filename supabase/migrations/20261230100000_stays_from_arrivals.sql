alter table public.residents alter column first_name drop not null;
alter table public.residents alter column last_name drop not null;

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
  else
    update public.residents
       set check_out_date = now(), status = 'CHECKED_OUT'
     where room_id = new.id and status = 'ACTIVE';
  end if;
  return null;
end $$;
revoke all on function public.record_stay() from public, anon, authenticated;

drop trigger if exists rooms_record_stay on public.rooms;
create trigger rooms_record_stay
  after update of is_occupied on public.rooms
  for each row when (new.is_occupied is distinct from old.is_occupied)
  execute function public.record_stay();

update public.residents r
   set check_out_date = least(r.check_out_date, now()), status = 'CHECKED_OUT'
  from public.rooms m
 where m.id = r.room_id and r.status = 'ACTIVE' and not m.is_occupied;

insert into public.residents (hotel_id, room_id, check_in_date, status)
select m.hotel_id, m.id, now(), 'ACTIVE'
  from public.rooms m
 where m.is_occupied
   and not exists (select 1 from public.residents r where r.room_id = m.id and r.status = 'ACTIVE');
