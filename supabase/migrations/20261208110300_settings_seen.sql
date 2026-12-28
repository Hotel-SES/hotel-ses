create or replace function public.set_role_rights(p_role text, p_capabilities text[], p_seen text[])
returns table (added text[], removed text[], stale boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  had text[];
begin
  if not public.app_can('access.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('role_rights:' || public.app_hotel_id() || ':' || p_role, 0));

  select coalesce(array_agg(rc.capability), '{}') into had
  from public.role_capabilities rc
  where rc.hotel_id = public.app_hotel_id() and rc.role = p_role;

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
