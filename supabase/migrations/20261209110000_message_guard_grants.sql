-- =====================================================================
-- MIGRATION: message_guard_grants
--
-- The app no longer sends sender_name or edited_at (live since d2bcfd6); message_guard
-- sets them. The browser's role loses the right to write them. deleted_at stays
-- writable: setting it is how a message is deleted (message_guard stamps the time).
-- =====================================================================

revoke insert (sender_name) on public.messages from authenticated;
revoke update (edited_at) on public.messages from authenticated;
