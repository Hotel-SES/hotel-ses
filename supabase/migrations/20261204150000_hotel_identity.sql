-- =====================================================================
-- MIGRATION: the hotel's identity is data, not code
--
--   hotels.name, description, city, country   shown on the sign-in page, in the header,
--                                              on printed slips and reports, and in the
--                                              privacy and terms pages; set by the admin
--                                              in Paramètres › Hôtel
--   hotels.logo_path                           the logo, in the public bucket hotel-public
--                                              (<hotel id>/logo-<random>.<ext>); none: the
--                                              app shows the hotel's initial
--   bucket hotel-public                        public read (the sign-in page shows the logo
--                                              before anyone signs in); PNG, JPEG or WebP,
--                                              1 MB at most; written only by the server
--                                              (signed upload links, lib/server/hotel.ts)
--
-- Until now the name was a constant in lib/roles.ts and the logo a file of the app.
-- « Hotel SES » (the product) and the time zone (Africa/Tunis) stay in the code.
-- Only adds; re-runnable.
-- =====================================================================

-- 1. Identity -------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'hotels' and column_name = 'city'
  ) then
    alter table public.hotels
      add column description text not null default '',
      add column city text not null default '',
      add column country text not null default 'Tunisie',
      add column logo_path text;
    -- this hotel: the city its privacy page named until now
    update public.hotels set city = 'Hammamet';
  end if;
end $$;

alter table public.hotels drop constraint if exists hotels_name_length;
alter table public.hotels add constraint hotels_name_length check (char_length(btrim(name)) between 2 and 120);
alter table public.hotels drop constraint if exists hotels_description_length;
alter table public.hotels add constraint hotels_description_length check (char_length(description) <= 500);
alter table public.hotels drop constraint if exists hotels_place_length;
alter table public.hotels add constraint hotels_place_length check (char_length(city) <= 80 and char_length(btrim(country)) between 2 and 80);
alter table public.hotels drop constraint if exists hotels_logo_path_shape;
alter table public.hotels add constraint hotels_logo_path_shape check (logo_path is null or logo_path ~ ('^' || id || '/logo-[a-z0-9]+\.(png|jpg|webp)$'));

-- 2. Who changes it: the admin, their own hotel (policy hotels_admin_update), these columns
grant update (name, description, city, country, logo_path, room_sides_by_parity) on public.hotels to authenticated;

-- 3. Who reads it before signing in: the identity only, never the settings
drop policy if exists hotels_public_identity on public.hotels;
create policy hotels_public_identity on public.hotels for select to anon using (true);
revoke select on public.hotels from anon;
grant select (id, name, description, city, country, logo_path) on public.hotels to anon;

-- 4. The logo's bucket ----------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hotel-public', 'hotel-public', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Check after running:
--   select name, city, country, logo_path from public.hotels;      -- Hammamet, Tunisie, null
--   select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'hotel-public';
--   signed out (publishable key): select id, name from hotels -> the row; select room_sides_by_parity -> refused
