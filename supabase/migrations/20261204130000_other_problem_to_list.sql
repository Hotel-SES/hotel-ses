-- =====================================================================
-- MIGRATION: an « Autre » that keeps coming back joins the problem list
--
--   other_problem_names(days)   each « Autre » name as written, per service: how many
--                    requests in all, how many in the last `days`, the latest. Names and
--                    counts only: the IT manager reads no request (guests, rooms).
--   move_other_problems(item_id, names)   moves the requests whose « Autre » words are
--                    one of `names` onto a problem of the list: category = its code,
--                    the words cleared. IT manager and admin only (they manage the
--                    list but do not edit requests, hence a checked function).
--
-- The app proposes it on « Listes » for a name given 3 times or more in 30 days, with
-- the names that differ only slightly (« de / du plafond »); the person picks which.
-- The words that are cleared are kept in the activity log by the app.
-- Only adds; re-runnable.
-- =====================================================================

create or replace function public.other_problem_names(p_days integer)
returns table (other_problem text, department text, total integer, recent integer, last_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.app_role() not in ('it', 'admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select r.other_problem, r.department, count(*)::integer,
      (count(*) filter (where r.created_at >= now() - make_interval(days => p_days)))::integer,
      max(r.created_at)
    from public.reclamations r
    where r.hotel_id = public.app_hotel_id() and r.category = 'Other' and r.other_problem is not null
    group by r.other_problem, r.department;
end $$;
revoke all on function public.other_problem_names(integer) from public, anon;
grant execute on function public.other_problem_names(integer) to authenticated;

create or replace function public.move_other_problems(p_item_id bigint, p_names text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  target text;
  moved integer;
begin
  if public.app_role() not in ('it', 'admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select i.code into target from public.list_items i
  where i.id = p_item_id and i.list = 'problem' and i.archived_at is null and i.hotel_id = public.app_hotel_id();
  if target is null then
    raise exception 'unknown problem' using errcode = '22023';
  end if;
  update public.reclamations r set category = target, other_problem = null
  where r.hotel_id = public.app_hotel_id() and r.category = 'Other' and r.other_problem = any (p_names);
  get diagnostics moved = row_count;
  return moved;
end $$;
revoke all on function public.move_other_problems(bigint, text[]) from public, anon;
grant execute on function public.move_other_problems(bigint, text[]) to authenticated;
