alter table public.message_attachments
  add column if not exists waveform smallint[]
  check (waveform is null or (cardinality(waveform) <= 48 and 0 <= all (waveform) and 100 >= all (waveform) and mime_type like 'audio/%'));
