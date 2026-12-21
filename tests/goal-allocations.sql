-- Staging only. Replace the placeholder with an existing test user's UUID.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','REPLACE_WITH_TEST_USER_UUID',true);
do $$
declare
  a uuid;
  g uuid;
  rejected boolean := false;
begin
  insert into public.money_accounts(name,kind,opening) values ('Test pool','savings',50000) returning id into a;
  insert into public.goals(title,category,target_amount,saving_account_id,allocated_amount)
    values('Laptop','Career',40000,a,30000) returning id into g;
  insert into public.goals(title,category,target_amount,saving_account_id,allocated_amount)
    values('Bike','Recreation',50000,a,15000);
  begin
    update public.goals set allocated_amount=40000 where id=g;
  exception when raise_exception then
    if sqlerrm not like 'The allocation exceeds%' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'Excess reservation accepted'; end if;
  update public.goals set done=true where id=g;
  if exists(select 1 from public.goals where id=g and allocated_amount is not null)
    then raise exception 'Completion did not release amount'; end if;
  if (select balance from public.money_balances where account_id=a) is distinct from 50000
    then raise exception 'Ledger changed'; end if;
end $$;
rollback;
