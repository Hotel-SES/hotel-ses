-- =====================================================================
-- MIGRATION: rename_group
--
-- Renaming a group, by whoever manages it (can_manage_group: groups.manage, or the
-- chef of the group's service). The journal line is written here, with the old name,
-- so no rename goes unrecorded. The members' screens follow through the existing
-- chat_conversation_event trigger (after update of name).
-- =====================================================================

create or replace function public.rename_group(p_conversation bigint, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_department text;
  v_previous text;
  v_name text := btrim(coalesce(p_name, ''));
begin
  select c.department, c.name into v_department, v_previous
  from public.conversations c where c.id = p_conversation and c.kind = 'group' for update;
  if not found then raise exception 'Groupe introuvable.' using errcode = 'P0002'; end if;
  if not public.can_manage_group(v_department) then
    raise exception 'Seuls l’administrateur, la direction, les RH et le chef du service renomment ce groupe.' using errcode = '42501';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'Donnez un nom au groupe (80 caractères au plus).' using errcode = '22023';
  end if;
  if v_name = v_previous then return; end if;
  update public.conversations set name = v_name where id = p_conversation;
  insert into public.activity_log (actor_name, action, entity, entity_id, details)
  values (coalesce((select s.full_name from public.staff s where s.id = public.app_staff_id()), 'Compte sans fiche'), 'group.rename', 'group', p_conversation::text,
          jsonb_build_object('name', v_name, 'previous_name', v_previous));
end $$;
revoke all on function public.rename_group(bigint, text) from public, anon;
grant execute on function public.rename_group(bigint, text) to authenticated;
