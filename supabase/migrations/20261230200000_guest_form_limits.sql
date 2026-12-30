create table if not exists public.guest_checkin_senders (
  id bigint generated always as identity primary key,
  sender text not null check (sender ~ '^[0-9a-f]{64}$'),
  sent_at timestamptz not null default now()
);
create index if not exists guest_checkin_senders_recent on public.guest_checkin_senders (sender, sent_at);
alter table public.guest_checkin_senders enable row level security;
revoke all on public.guest_checkin_senders from public, anon, authenticated;

drop function if exists public.submit_guest_checkin(text, jsonb, text, text, int);
create function public.submit_guest_checkin(p_code text, p_people jsonb, p_language text, p_signature text, p_consent_version int, p_sender text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  hotel bigint;
  party constant uuid := gen_random_uuid();
  short text;
  people int;
begin
  select id into hotel from public.hotels where checkin_code = p_code for update;
  if hotel is null then
    return jsonb_build_object('state', 'closed');
  end if;
  people := jsonb_array_length(p_people);
  if people not between 1 and 9 then
    raise exception 'A guest form holds 1 to 9 people' using errcode = '23514';
  end if;
  if (select count(*) from public.guest_checkins where hotel_id = hotel and source = 'guest' and is_lead and created_at > now() - interval '5 minutes') >= 60
     or (select count(*) from public.guest_checkins where hotel_id = hotel and source = 'guest' and is_lead and status = 'WAITING') >= 2000
     or (p_sender is not null and (select count(*) from public.guest_checkin_senders where sender = p_sender and sent_at > now() - interval '10 minutes') >= 20) then
    return jsonb_build_object('state', 'busy');
  end if;
  loop
    select string_agg(substr(letters, 1 + floor(random() * 32)::int, 1), '') into short from generate_series(1, 4);
    exit when not exists (select 1 from public.guest_checkins where hotel_id = hotel and code = short and status = 'WAITING');
  end loop;
  insert into public.guest_checkins (
    hotel_id, party_id, is_lead, code, language, last_name, first_name, birth_date, nationality, document_type, document_number,
    phone, home_address, signature, consent_version, departure_date, child_count
  )
  select
    hotel, party, n = 1, short, p_language, person ->> 'last_name', person ->> 'first_name', (person ->> 'birth_date')::date,
    person ->> 'nationality', person ->> 'document_type', person ->> 'document_number',
    person ->> 'phone', person ->> 'home_address',
    case when n = 1 then p_signature end, case when n = 1 then p_consent_version end,
    (person ->> 'departure_date')::date, case when n = 1 then coalesce((person ->> 'child_count')::smallint, 0) else 0 end
  from jsonb_array_elements(p_people) with ordinality as t (person, n)
  order by n;
  delete from public.guest_checkin_senders where sent_at < now() - interval '10 minutes';
  if p_sender is not null then
    insert into public.guest_checkin_senders (sender) values (p_sender);
  end if;
  return jsonb_build_object('state', 'received', 'code', short);
end $$;
revoke all on function public.submit_guest_checkin(text, jsonb, text, text, int, text) from public, anon, authenticated;
grant execute on function public.submit_guest_checkin(text, jsonb, text, text, int, text) to service_role;

select cron.schedule('purge-guest-checkin-senders', '23 * * * *', 'delete from public.guest_checkin_senders where sent_at < now() - interval ''10 minutes''');
