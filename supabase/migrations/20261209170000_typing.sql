-- =====================================================================
-- MIGRATION: typing
--
-- « … écrit » : a member's app sends a `typing` broadcast on the conversation's private
-- channel while they type; nothing is stored. Only members may send it (the admin
-- reading a group without being in it may not), and only that event.
-- =====================================================================

drop policy if exists chat_typing on realtime.messages;
create policy chat_typing on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and realtime.messages.event = 'typing'
    and (select realtime.topic()) ~ '^conversation:[0-9]{1,15}$'
    and public.is_conversation_member(substr((select realtime.topic()), 14)::bigint)
  );
