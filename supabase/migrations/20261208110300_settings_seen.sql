-- « Droits d’accès » saves only over what the admin saw (lib/server/clash.ts): two admins,
-- or one admin on two devices, may edit the same access at once, and the second save
-- would silently undo the first. set_role_rights gains `p_seen`, the access's rights as
-- the screen showed them: the rights are replaced only if they are still exactly those,
-- in the same transaction; otherwise nothing changes and `stale` comes back true
-- (app/access-actions.ts says why and the screen loads the current rights).
--
-- A new overload beside the two-argument one: the deployed app keeps calling that one
-- until the release that sends `p_seen` is live. Drop set_role_rights(text, text[]) in
-- a later migration, once it is.
-- Only adds: nothing existing changes.

create or replace function public.set_role_rights(p_role text, p_capabilities text[], p_seen text[])
returns table (added text[], removed text[], stale boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  had text[];
begin
  -- said plainly, rather than a delete the table's rules would turn into « nothing removed »
  if not public.app_can('access.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- Two saves of the same access at once: the second waits here until the first has
  -- committed, then reads the rights it wrote (read committed: each statement sees what
  -- was committed before it) and finds them changed. Without the lock both could read
  -- the old rights, both match, and the second overwrite the first. A role with no
  -- rights has no row to lock, hence an advisory lock on (hotel, role).
  perform pg_advisory_xact_lock(hashtextextended('role_rights:' || public.app_hotel_id() || ':' || p_role, 0));

  select coalesce(array_agg(rc.capability), '{}') into had
  from public.role_capabilities rc
  where rc.hotel_id = public.app_hotel_id() and rc.role = p_role;

  -- the same set, in any order (no seen list at all counts as changed)
  if not coalesce(had <@ p_seen and p_seen <@ had, false) then
    added := '{}';
    removed := '{}';
    stale := true;
    return next;
    return;
  end if;

  added := array(select distinct c from unnest(p_capabilities) c where c <> all (had));
  removed := array(select c from unnest(had) c where c <> all (p_capabilities));
  stale := false;

  delete from public.role_capabilities rc
  where rc.hotel_id = public.app_hotel_id() and rc.role = p_role and rc.capability = any (removed);
  insert into public.role_capabilities (hotel_id, role, capability)
  select public.app_hotel_id(), p_role, c from unnest(added) c;

  return next;
end $$;
revoke all on function public.set_role_rights(text, text[], text[]) from public;
grant execute on function public.set_role_rights(text, text[], text[]) to authenticated;
