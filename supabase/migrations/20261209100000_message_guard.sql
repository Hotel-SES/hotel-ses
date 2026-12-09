-- =====================================================================
-- MIGRATION: message_guard
--
-- The database, not the browser, decides what a message says about itself:
--   sender_name   the sender's name from their staff record
--   edited_at     stamped now() whenever the text changes
--   deleted_at    stamped now(), and the text erased
--   deleted       a deleted message never changes again (nor comes back)
-- Only adds; the app still sends these fields until the next migration revokes them.
-- =====================================================================

create or replace function public.message_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  if new.deleted_at is not null then
    new.deleted_at := now();
    new.body := '';
    new.edited_at := old.edited_at;
  elsif new.body is distinct from old.body then
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end $$;

revoke all on function public.message_guard() from public, anon, authenticated;

drop trigger if exists message_guard on public.messages;
create trigger message_guard before insert or update on public.messages
  for each row execute function public.message_guard();
