create or replace function public.move_list_item(p_id bigint, p_up boolean, p_neighbor bigint)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  moving public.list_items;
  ids bigint[];
  here integer;
  there integer;
begin
  select * into moving from public.list_items i where i.id = p_id and i.hotel_id = public.app_hotel_id() for update;
  if not found or moving.archived_at is not null then
    return false;
  end if;

  perform 1 from public.list_items i
  where i.hotel_id = moving.hotel_id and i.list = moving.list and i.department is not distinct from moving.department and i.archived_at is null
  for update;
  select array_agg(i.id order by i.position, i.label, i.id) into ids from public.list_items i
  where i.hotel_id = moving.hotel_id and i.list = moving.list and i.department is not distinct from moving.department and i.archived_at is null;

  here := array_position(ids, p_id);
  there := case when p_up then here - 1 else here + 1 end;
  if there < 1 or there > cardinality(ids) or ids[there] <> p_neighbor then
    return false;
  end if;
  ids[here] := p_neighbor;
  ids[there] := p_id;

  update public.list_items i set position = n.place * 10
  from unnest(ids) with ordinality as n(id, place)
  where i.id = n.id and i.position <> n.place * 10;
  return true;
end $$;
revoke all on function public.move_list_item(bigint, boolean, bigint) from public, anon;
grant execute on function public.move_list_item(bigint, boolean, bigint) to authenticated;
