-- =====================================================================
-- MIGRATION: message_search
--
-- Search in every message one may read, in French, accents ignored (« cafe » finds
-- « café »), each word matching the start of a word (« chamb » finds « chambres »).
--   fr_unaccent      the French configuration with unaccent before the stemmer
--   messages.search  the text's lexemes, kept by the database (generated), GIN-indexed
--   search_messages  security invoker: the row rules of messages apply, so a person
--                    only finds what they may read (can_see_conversation); deleted
--                    messages are never found. Newest first.
-- =====================================================================

create extension if not exists unaccent with schema extensions;

do $$
begin
  if not exists (select 1 from pg_ts_config where cfgname = 'fr_unaccent' and cfgnamespace = 'public'::regnamespace) then
    create text search configuration public.fr_unaccent (copy = pg_catalog.french);
    alter text search configuration public.fr_unaccent
      alter mapping for hword, hword_part, word with extensions.unaccent, french_stem;
  end if;
end $$;

alter table public.messages
  add column if not exists search tsvector generated always as (to_tsvector('public.fr_unaccent'::regconfig, body)) stored;
create index if not exists idx_messages_search on public.messages using gin (search);

-- the words typed, each as a prefix, all required; null when nothing searchable was typed
create or replace function public.message_search_query(p_query text)
returns tsquery
language sql
immutable
set search_path = ''
as $$
  select case when count(*) = 0 then null
    else to_tsquery('public.fr_unaccent'::regconfig, string_agg(quote_literal(w) || ':*', ' & ')) end
  from (
    select w from regexp_split_to_table(left(coalesce(p_query, ''), 200), '[\s[:punct:]’«»…]+') as w
    where w <> ''
    limit 8
  ) words
$$;

create or replace function public.search_messages(p_query text, p_conversation bigint default null, p_limit int default 30)
returns table (id bigint, conversation_id bigint, sender_staff_id bigint, sender_name text, created_at timestamptz, snippet text)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.id, m.conversation_id, m.sender_staff_id, m.sender_name, m.created_at,
         ts_headline('public.fr_unaccent'::regconfig, m.body, q.tsq,
                     'StartSel=⟦, StopSel=⟧, MaxWords=20, MinWords=8, ShortWord=2, MaxFragments=1, FragmentDelimiter=" … "')
  from (select public.message_search_query(p_query) as tsq) q
  join public.messages m on m.search @@ q.tsq
  where q.tsq is not null
    and m.deleted_at is null
    and (p_conversation is null or m.conversation_id = p_conversation)
  order by m.created_at desc, m.id desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;

revoke all on function public.message_search_query(text) from public, anon;
revoke all on function public.search_messages(text, bigint, int) from public, anon;
grant execute on function public.message_search_query(text) to authenticated;
grant execute on function public.search_messages(text, bigint, int) to authenticated;
