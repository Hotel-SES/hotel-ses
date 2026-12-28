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

