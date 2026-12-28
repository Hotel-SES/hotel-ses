create or replace function public.chat_inbox(p_conversation bigint, p_staff bigint default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
begin
  for m in
    select staff_id from public.conversation_members
    where conversation_id = p_conversation and (p_staff is null or staff_id = p_staff)
  loop
    perform realtime.send(jsonb_build_object('conversation_id', p_conversation), 'conversations', 'inbox:' || m.staff_id, true);
  end loop;
end $$;

create or replace function public.chat_message_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_conversation bigint := (v_row ->> 'conversation_id')::bigint;
  v_message bigint := coalesce(v_row ->> 'message_id', v_row ->> 'id')::bigint;
begin
  perform realtime.send(jsonb_build_object('message_id', v_message), 'message', 'conversation:' || v_conversation, true);
  if tg_table_name = 'messages' then perform public.chat_inbox(v_conversation); end if;
  return null;
end $$;

create or replace function public.chat_member_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation bigint := coalesce(new.conversation_id, old.conversation_id);
  v_staff bigint := coalesce(new.staff_id, old.staff_id);
begin
  if tg_op = 'UPDATE' then
    if new.last_read_at is distinct from old.last_read_at then
      perform realtime.send(jsonb_build_object('staff_id', v_staff, 'last_read_at', new.last_read_at), 'read', 'conversation:' || v_conversation, true);
    end if;
  else
    perform realtime.send('{}'::jsonb, 'details', 'conversation:' || v_conversation, true);
    if tg_op = 'DELETE' then
      perform realtime.send(jsonb_build_object('conversation_id', v_conversation), 'conversations', 'inbox:' || v_staff, true);
    end if;
  end if;
  if tg_op <> 'DELETE' then perform public.chat_inbox(v_conversation, v_staff); end if;
  return null;
end $$;

create or replace function public.chat_conversation_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'details', 'conversation:' || new.id, true);
  perform public.chat_inbox(new.id);
  return null;
end $$;

revoke all on function public.chat_inbox(bigint, bigint), public.chat_message_event(), public.chat_member_event(), public.chat_conversation_event() from public, anon, authenticated;

drop trigger if exists chat_message_event on public.messages;
create trigger chat_message_event after insert or update on public.messages
  for each row execute function public.chat_message_event();
drop trigger if exists chat_message_event on public.message_attachments;
create trigger chat_message_event after insert or delete on public.message_attachments
  for each row execute function public.chat_message_event();
drop trigger if exists chat_message_event on public.message_reactions;
create trigger chat_message_event after insert or update or delete on public.message_reactions
  for each row execute function public.chat_message_event();
drop trigger if exists chat_member_event on public.conversation_members;
create trigger chat_member_event after insert or delete or update of last_read_at, muted, is_owner on public.conversation_members
  for each row execute function public.chat_member_event();
drop trigger if exists chat_conversation_event on public.conversations;
create trigger chat_conversation_event after update of name on public.conversations
  for each row when (new.name is distinct from old.name) execute function public.chat_conversation_event();

drop policy if exists chat_receive on realtime.messages;
create policy chat_receive on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and case
      when (select realtime.topic()) ~ '^conversation:[0-9]{1,15}$' then public.can_see_conversation(substr((select realtime.topic()), 14)::bigint)
      when (select realtime.topic()) ~ '^inbox:[0-9]{1,15}$' then substr((select realtime.topic()), 7)::bigint = public.app_staff_id()
      else false
    end
  );
