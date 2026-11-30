-- =====================================================================
-- MIGRATION: reminders (the personal agenda, /calendar)
--
--   reminders   what a person asked to be reminded of, and when
--
-- A person sees, adds, changes and removes only their own reminders. When one falls
-- due, send_due_reminders() turns it into a notification (the bell, live), once; a
-- scheduled job runs it every minute (next migration). Changing the time of a
-- reminder arms it again.
-- Only adds; re-runnable.
-- =====================================================================

create table if not exists public.reminders (
  id bigint generated always as identity primary key,
  hotel_id bigint not null default public.app_hotel_id() references public.hotels (id),
  staff_id bigint not null default public.app_staff_id() references public.staff (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  note text check (note is null or char_length(note) <= 1000),
  remind_at timestamptz not null,
  done_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_reminders_mine on public.reminders (staff_id, remind_at);
create index if not exists idx_reminders_due on public.reminders (remind_at) where notified_at is null and done_at is null;

alter table public.reminders enable row level security;
drop policy if exists reminders_own_read on public.reminders;
drop policy if exists reminders_own_insert on public.reminders;
drop policy if exists reminders_own_update on public.reminders;
drop policy if exists reminders_own_delete on public.reminders;
create policy reminders_own_read on public.reminders for select to authenticated
  using (staff_id = public.app_staff_id());
create policy reminders_own_insert on public.reminders for insert to authenticated
  with check (staff_id = public.app_staff_id());
create policy reminders_own_update on public.reminders for update to authenticated
  using (staff_id = public.app_staff_id())
  with check (staff_id = public.app_staff_id());
create policy reminders_own_delete on public.reminders for delete to authenticated
  using (staff_id = public.app_staff_id());

-- the browser writes the reminder itself; whose it is and whether it was sent are not its to set
revoke all on public.reminders from anon, authenticated;
grant select, delete on public.reminders to authenticated;
grant insert (title, note, remind_at) on public.reminders to authenticated;
grant update (title, note, remind_at, done_at) on public.reminders to authenticated;

-- a new time arms the reminder again
create or replace function public.reminders_rearm()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.remind_at is distinct from old.remind_at then
    new.notified_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists reminders_rearm on public.reminders;
create trigger reminders_rearm before update on public.reminders
  for each row execute function public.reminders_rearm();

-- Due reminders become notifications, each once. Returns how many were sent.
create or replace function public.send_due_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  sent integer;
begin
  with due as (
    update public.reminders r
       set notified_at = now()
     where r.notified_at is null
       and r.done_at is null
       and r.remind_at <= now()
    returning r.hotel_id, r.staff_id, r.title, r.note, r.remind_at
  )
  insert into public.notifications (hotel_id, staff_id, kind, title, body, link)
  select hotel_id, staff_id, 'reminder', 'Rappel : ' || title, note,
         '/calendar?date=' || to_char(remind_at at time zone 'Africa/Tunis', 'YYYY-MM-DD')
    from due;
  get diagnostics sent = row_count;
  return sent;
end;
$$;
revoke all on function public.send_due_reminders() from public, anon, authenticated;
