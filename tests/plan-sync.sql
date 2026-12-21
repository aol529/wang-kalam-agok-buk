-- Staging only. Set the UUID to a test auth user with no plan on 2099-12-28.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TEST_USER_UUID',true);
do $$
declare
  d date := date '2099-12-28';
  a jsonb;
  b jsonb;
  n bigint;
begin
  if exists(select 1 from public.day_plans where plan_date=d) then raise exception 'Choose an unused day'; end if;
  select count(*) into n from public.journal_entries where entry_date=d;
  a := public.wkab_save_plan(d,0,'first','[]'::jsonb,'')->0;
  if (a->>'plan_revision')::bigint is distinct from 1 then raise exception 'Revision failed'; end if;
  update public.day_plans set updated_at=now() where plan_date=d;
  b := public.wkab_save_plan(d,1,'second','[]'::jsonb,'')->0;
  if b->>'intention' is distinct from 'second' then raise exception 'Fresh save failed'; end if;
  b := public.wkab_save_plan(d,1,'second','[]'::jsonb,'')->0;
  if b->>'conflicted' is distinct from 'false' then raise exception 'Identical retry failed'; end if;
  b := public.wkab_save_plan(d,1,'stale','[]'::jsonb,'')->0;
  if b->>'conflicted' is distinct from 'true' or b->>'intention' is distinct from 'second'
    or (select count(*) from public.journal_entries where entry_date=d) <> n+1 then
    raise exception 'Conflict recovery failed';
  end if;
end $$;
rollback;
