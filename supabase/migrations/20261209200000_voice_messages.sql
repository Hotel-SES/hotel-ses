-- =====================================================================
-- MIGRATION: voice_messages
--
-- A voice message is an audio attachment. Its length is stored as recorded: files
-- recorded in a browser (WebM) often carry no duration a player can read.
-- =====================================================================

alter table public.message_attachments
  add column if not exists duration_ms integer
  check (duration_ms is null or (duration_ms between 0 and 600000 and mime_type like 'audio/%'));
