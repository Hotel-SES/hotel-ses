-- =====================================================================
-- MIGRATION: live counts on the top bar (messages, calendar)
--
--   reminders.seen_at         when the person a reminder is for first saw it in their
--                             calendar; null: still new. Only reminders left by someone
--                             else count (one's own are never "new")
--   mark_calendar_seen()      opening the calendar marks one's new reminders seen; the
--                             person a reminder is for may not change it otherwise
--                             (reminders_guard), hence a function
--   publication               reminders join supabase_realtime: the calendar's count and
--                             an open calendar update the moment a reminder is left. Each
--                             subscriber receives only the rows it may read (its own, or
--                             those it wrote)
--
-- Existing reminders count as seen: nobody opens the app to a pile of old "new" ones.
-- Only adds; re-runnable.
-- =====================================================================

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reminders' and column_name = 'seen_at'
  ) then
    alter table public.reminders add column seen_at timestamptz;
    update public.reminders set seen_at = now();
  end if;
end $$;

-- the count is read on every page: by person, only what is still new
create index if not exists idx_reminders_new on public.reminders (staff_id) where seen_at is null;

create or replace function public.mark_calendar_seen()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  seen integer;
begin
  update public.reminders
     set seen_at = now()
   where staff_id = public.app_staff_id()
     and seen_at is null;
  get diagnostics seen = row_count;
  return seen;
end;
$$;
revoke all on function public.mark_calendar_seen() from public, anon;
grant execute on function public.mark_calendar_seen() to authenticated;

-- one's own reminders are seen as they are written
create or replace function public.reminders_seen_own()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.created_by_staff_id is not distinct from new.staff_id then
    new.seen_at := coalesce(new.seen_at, now());
  end if;
  return new;
end;
$$;
drop trigger if exists reminders_seen_own on public.reminders;
create trigger reminders_seen_own before insert on public.reminders
  for each row execute function public.reminders_seen_own();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'reminders') then
    alter publication supabase_realtime add table public.reminders;
  end if;
end $$;

-- Check after running:
--   select count(*) filter (where seen_at is null) from public.reminders;            -- 0
--   select tablename from pg_publication_tables where pubname = 'supabase_realtime'; -- includes reminders
