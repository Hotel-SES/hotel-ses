-- Who a group message tags (« @Sarra Bouslama », « @tous »). The app reads the names in the
-- text; the database keeps only members of the group, and « @tous » only from whoever manages it.
alter table public.messages
  add column if not exists mentions bigint[] not null default '{}',
  add column if not exists mentions_all boolean not null default false;
grant insert (mentions, mentions_all), update (mentions, mentions_all) on public.messages to authenticated;

create or replace function public.message_mentions_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_department text;
begin
  if new.kind = 'text' and new.deleted_at is null then
    -- the tags change only with the text
    if tg_op = 'UPDATE' and new.body is not distinct from old.body then
      new.mentions := old.mentions;
      new.mentions_all := old.mentions_all;
      return new;
    end if;
    select c.kind, c.department into v_kind, v_department from public.conversations c where c.id = new.conversation_id;
  end if;
  if v_kind is distinct from 'group' then
    new.mentions := '{}';
    new.mentions_all := false;
    return new;
  end if;
  new.mentions := coalesce((
    select array_agg(m.staff_id order by m.staff_id) from public.conversation_members m
     where m.conversation_id = new.conversation_id and m.staff_id = any (new.mentions) and m.staff_id is distinct from new.sender_staff_id
  ), '{}');
  new.mentions_all := coalesce(new.mentions_all and public.can_manage_group(v_department), false);
  return new;
end $$;
revoke all on function public.message_mentions_check() from public, anon, authenticated;

-- after message_guard (triggers run by name), which settles the conversation and the sender
drop trigger if exists message_mentions_check on public.messages;
create trigger message_mentions_check before insert or update on public.messages
  for each row execute function public.message_mentions_check();
