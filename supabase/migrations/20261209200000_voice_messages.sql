alter table public.message_attachments
  add column if not exists duration_ms integer
  check (duration_ms is null or (duration_ms between 0 and 600000 and mime_type like 'audio/%'));
