-- =====================================================================
-- MIGRATION: « Monter » / « Descendre » on « Configuration » move past the item the person saw
--
--   move_list_item(id, up, neighbor)   swaps an item with `neighbor`, the item the screen
--                    showed just above it (up) or just below it (down), then numbers its
--                    group 10, 20, 30… Returns false, and changes nothing, when that is no
--                    longer so: the item was archived, or someone reordered, added or
--                    archived in the group since the screen loaded. The app then says so
--                    and shows the current order (lib/server/clash.ts).
--
-- Why a function: the move was read, then written row by row from the app. A screen out of
-- date moved the item past another neighbour than the one shown, and two moves at the same
-- time could interleave. Here the group's rows are locked, checked and renumbered in one
-- transaction. `security invoker`: the rules of list_items apply as for the app's own
-- updates (lists.manage, or rooms.inventory for the blocks); « Administrateur » may move.
--
-- Only adds: the deployed app does not call it until the release that uses it.
-- Re-runnable. Applied with `supabase db push --remote` (README, Database).
-- =====================================================================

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

  -- the group as it is now, locked: a second move in the same group waits for this one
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

  -- positions 10, 20, 30…: only the items whose place changed are written
  update public.list_items i set position = n.place * 10
  from unnest(ids) with ordinality as n(id, place)
  where i.id = n.id and i.position <> n.place * 10;
  return true;
end $$;
revoke all on function public.move_list_item(bigint, boolean, bigint) from public, anon;
grant execute on function public.move_list_item(bigint, boolean, bigint) to authenticated;
