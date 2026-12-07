-- Photos of a request: what the problem looks like (a leak, a broken lamp), taken
-- with the phone when it is reported or while it is handled.
--
-- The files are in a private bucket (request-photos, created by the server on first
-- use): <request>/<random>.<jpg|png|webp>. The server hands out upload and viewing
-- links (secret key) only after this table's rules let the person see the request.
-- Who sees a photo: whoever sees its request (the request's own rules, through the
-- exists below). Who adds one: the same people, as themselves. Who removes one: the
-- person who added it, or the admin. Only adds: nothing existing changes.

create table if not exists public.reclamation_photos (
  id bigint generated always as identity primary key,
  reclamation_id bigint not null references public.reclamations (id) on delete cascade,
  path text not null unique check (path ~ '^[0-9]+/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_by_staff_id bigint references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  -- the file is under its request's folder
  constraint reclamation_photos_path_in_request check (split_part(path, '/', 1) = reclamation_id::text)
);
create index if not exists idx_reclamation_photos_request on public.reclamation_photos (reclamation_id);

alter table public.reclamation_photos enable row level security;

drop policy if exists photos_read on public.reclamation_photos;
create policy photos_read on public.reclamation_photos for select to authenticated
  using (exists (select 1 from public.reclamations r where r.id = reclamation_id));

drop policy if exists photos_add on public.reclamation_photos;
create policy photos_add on public.reclamation_photos for insert to authenticated
  with check (
    created_by_staff_id = public.app_staff_id()
    and exists (select 1 from public.reclamations r where r.id = reclamation_id)
  );

drop policy if exists photos_remove on public.reclamation_photos;
create policy photos_remove on public.reclamation_photos for delete to authenticated
  using (
    (created_by_staff_id = public.app_staff_id() or public.app_role() = 'admin')
    and exists (select 1 from public.reclamations r where r.id = reclamation_id)
  );

revoke all on public.reclamation_photos from anon;
revoke insert, update, delete on public.reclamation_photos from authenticated;
grant select, delete on public.reclamation_photos to authenticated;
grant insert (reclamation_id, path, mime_type, size_bytes, created_by_staff_id) on public.reclamation_photos to authenticated;

-- At most six photos a request: enough to show a problem, not a gallery.
create or replace function public.reclamation_photos_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.reclamation_photos where reclamation_id = new.reclamation_id) >= 6 then
    raise exception 'Six photos au plus par demande.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.reclamation_photos_limit() from public, anon, authenticated;

drop trigger if exists reclamation_photos_limit on public.reclamation_photos;
create trigger reclamation_photos_limit before insert on public.reclamation_photos
  for each row execute function public.reclamation_photos_limit();
