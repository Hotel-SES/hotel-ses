create or replace function public.set_role_rights(p_role text, p_capabilities text[])
returns table (added text[], removed text[])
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
  select coalesce(array_agg(rc.capability), '{}') into had
  from public.role_capabilities rc
  where rc.hotel_id = public.app_hotel_id() and rc.role = p_role;

  added := array(select distinct c from unnest(p_capabilities) c where c <> all (had));
  removed := array(select c from unnest(had) c where c <> all (p_capabilities));

  delete from public.role_capabilities rc
  where rc.hotel_id = public.app_hotel_id() and rc.role = p_role and rc.capability = any (removed);
  insert into public.role_capabilities (hotel_id, role, capability)
  select public.app_hotel_id(), p_role, c from unnest(added) c;

  return next;
end $$;
revoke all on function public.set_role_rights(text, text[]) from public;
grant execute on function public.set_role_rights(text, text[]) to authenticated;
