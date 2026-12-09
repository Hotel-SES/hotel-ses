-- =====================================================================
-- MIGRATION: online
--
-- « En ligne » : the app of each signed-in employee joins the private presence channel
-- `online` (Realtime Presence) while it is on screen; everyone with an employee record
-- sees who is there and joins it. Nothing is stored.
-- =====================================================================

drop policy if exists chat_online_see on realtime.messages;
create policy chat_online_see on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'presence'
    and (select realtime.topic()) = 'online'
    and public.app_staff_id() is not null
  );

drop policy if exists chat_online_join on realtime.messages;
create policy chat_online_join on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension = 'presence'
    and (select realtime.topic()) = 'online'
    and public.app_staff_id() is not null
  );
