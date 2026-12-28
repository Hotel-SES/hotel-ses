do $$
begin
  if to_regclass('public.profiles') is null then
    return;
  end if;
  if exists (
    select 1 from public.profiles p
    where not exists (select 1 from public.staff s where s.user_id = p.id)
  ) then
    raise exception 'An account in profiles is not on an employee record: run scripts/one_account_per_person.mjs first.';
  end if;
end $$;

drop trigger if exists profiles_mirror on public.profiles;
drop function if exists public.profiles_mirror_to_staff();
drop table if exists public.profiles;
