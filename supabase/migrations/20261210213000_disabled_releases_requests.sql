-- A disabled account can no longer act on a request: its open requests go back to its
-- service, with nobody on them (« À prendre »), as for an absence. The rest is
-- unchanged from 20261210210000_access_from_staff.sql. Re-runnable.

create or replace function public.staff_access_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_active and not new.is_active then
    delete from public.push_subscriptions where staff_id = new.id;
    update public.reclamations set assigned_staff_id = null
     where assigned_staff_id = new.id and status in ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS');
    if old.user_id is not null then
      perform public.end_account_sessions(old.user_id);
    end if;
  end if;
  perform realtime.send(jsonb_build_object('active', new.is_active), 'account', 'inbox:' || new.id, true);
  return new;
end
$$;

-- Check after running:
--   select prosrc like '%reclamations%' from pg_proc where proname = 'staff_access_changed';   -- true
