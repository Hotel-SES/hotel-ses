-- =====================================================================
-- MIGRATION: message_history_where
--
-- The journal line of an edited or deleted message says where it was: a group's name,
-- or the two people of a direct conversation (sender first), instead of « Discussion
-- directe ». Same rules otherwise as 20261209130000_message_history.
-- =====================================================================

create or replace function public.message_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_files jsonb;
  v_conversation text;
begin
  if tg_op = 'INSERT' then
    if new.sender_staff_id is not null then
      select s.full_name into new.sender_name from public.staff s where s.id = new.sender_staff_id;
      if new.sender_name is null then raise exception 'No employee record for this sender'; end if;
    end if;
    new.edited_at := null;
    new.deleted_at := null;
    return new;
  end if;

  if old.deleted_at is not null then
    raise exception 'A deleted message cannot be changed' using errcode = '42501';
  end if;
  -- what was written stays put
  new.sender_staff_id := old.sender_staff_id;
  new.sender_name := old.sender_name;
  new.conversation_id := old.conversation_id;
  new.created_at := old.created_at;
  new.reply_to_id := old.reply_to_id;

  -- where it was, for the journal: a group's name, or who a direct conversation is between
  select coalesce(c.name, 'Discussion ' || (
           select string_agg(s.full_name, ' / ' order by s.id = old.sender_staff_id desc, s.full_name)
           from public.conversation_members m join public.staff s on s.id = m.staff_id
           where m.conversation_id = c.id))
    into v_conversation from public.conversations c where c.id = old.conversation_id;

  if new.deleted_at is not null then
    if now() > old.created_at + interval '60 minutes' then
      raise exception 'message_delete_window' using errcode = '42501', hint = 'A message can be deleted within 60 minutes of sending';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('path', a.path, 'name', a.name, 'mime_type', a.mime_type, 'size_bytes', a.size_bytes) order by a.id), '[]'::jsonb)
      into v_files from public.message_attachments a where a.message_id = old.id;
    insert into public.message_revisions (message_id, conversation_id, kind, body, attachments, changed_by)
      values (old.id, old.conversation_id, 'delete', old.body, v_files, public.app_staff_id());
    -- members lose the files; the stored objects stay, for the history
    delete from public.message_attachments where message_id = old.id;
    new.deleted_at := now();
    new.body := '';
    new.edited_at := old.edited_at;
    insert into public.activity_log (actor_name, action, entity, entity_id, details)
      values (old.sender_name, 'message.delete', 'message', old.id::text,
              jsonb_build_object('conversation_id', old.conversation_id, 'conversation', v_conversation, 'files', jsonb_array_length(v_files)));
  elsif new.body is distinct from old.body then
    if now() > old.created_at + interval '15 minutes' then
      raise exception 'message_edit_window' using errcode = '42501', hint = 'A message can be edited within 15 minutes of sending';
    end if;
    insert into public.message_revisions (message_id, conversation_id, kind, body, changed_by)
      values (old.id, old.conversation_id, 'edit', old.body, public.app_staff_id());
    new.edited_at := now();
    insert into public.activity_log (actor_name, action, entity, entity_id, details)
      values (old.sender_name, 'message.edit', 'message', old.id::text,
              jsonb_build_object('conversation_id', old.conversation_id, 'conversation', v_conversation));
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end $$;

revoke all on function public.message_guard() from public, anon, authenticated;
