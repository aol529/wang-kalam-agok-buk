-- Run after 02 and 04, before upgrading both clients. Existing plans start at 1.
alter table public.day_plans add column if not exists plan_revision bigint not null default 1;

create or replace function public.wkab_plan_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.plan_revision := case when new.items = '[]'::jsonb and new.intention = '' and new.review = '' then 0 else 1 end;
  else
    new.plan_revision := old.plan_revision;
    if (new.items,new.intention,new.review) is distinct from (old.items,old.intention,old.review) then
      new.plan_revision := old.plan_revision + 1;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists wkab_revision on public.day_plans;
create trigger wkab_revision before insert or update on public.day_plans
for each row execute function public.wkab_plan_revision();

-- Lock the caller's day, including when two clients first create it together.
-- A stale write becomes a private recovery entry in the same transaction.
create or replace function public.wkab_save_plan(p_date date, p_revision bigint,
  p_intention text, p_items jsonb, p_review text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  u uuid := auth.uid();
  r public.day_plans%rowtype;
  conflicted boolean := false;
begin
  if u is null or p_revision is null or p_date is null or p_intention is null
    or p_review is null or jsonb_typeof(p_items) is distinct from 'array'
    then raise exception 'Invalid plan'; end if;
  insert into public.day_plans(owner_id,plan_date) values(u,p_date)
    on conflict(owner_id,plan_date) do nothing;
  select * into strict r from public.day_plans where owner_id=u and plan_date=p_date for update;
  if (r.intention,r.items,r.review) is distinct from (p_intention,p_items,p_review) then
    if r.plan_revision = p_revision then
      update public.day_plans set intention=p_intention,items=p_items,review=p_review,updated_at=now()
        where owner_id=u and plan_date=p_date returning * into r;
    else
      conflicted := true;
      insert into public.journal_entries(owner_id,entry_date,title,body)
        values(u,p_date,'Planner recovery · ' || p_date::text,
          'Intention' || chr(10) || p_intention || chr(10) || 'Tasks' || chr(10) ||
          jsonb_pretty(p_items) || chr(10) || 'Review' || chr(10) || p_review);
    end if;
  end if;
  return jsonb_build_array(to_jsonb(r) || jsonb_build_object('conflicted',conflicted));
end $$;
revoke all on function public.wkab_save_plan(date,bigint,text,jsonb,text) from public,anon;
grant execute on function public.wkab_save_plan(date,bigint,text,jsonb,text) to authenticated;
