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

grant update (name, description, city, country, logo_path, room_sides_by_parity) on public.hotels to authenticated;

drop policy if exists hotels_public_identity on public.hotels;
create policy hotels_public_identity on public.hotels for select to anon using (true);
revoke select on public.hotels from anon;
grant select (id, name, description, city, country, logo_path) on public.hotels to anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hotel-public', 'hotel-public', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

