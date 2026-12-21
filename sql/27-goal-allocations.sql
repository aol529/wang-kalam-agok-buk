-- Apply after 13 and 25. No transfers or ledger changes.
alter table public.goals add column if not exists allocated_amount numeric;

create or replace function public.wkab_check_allocation() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  available numeric;
  reserved numeric;
begin
  -- Also handles ON DELETE SET NULL when an account is removed.
  if new.saving_account_id is null or new.done or coalesce(new.target_amount,0) <= 0 then
    new.allocated_amount := null;
    return new;
  end if;
  if new.allocated_amount is null then return new; end if;
  if new.allocated_amount < 0 or new.allocated_amount > new.target_amount
     or new.allocated_amount <> trunc(new.allocated_amount) or new.allocated_amount > 9999999999 then
    raise exception 'Enter whole KES from zero up to the goal target';
  end if;
  if tg_op='UPDATE' then
    if old.saving_account_id = new.saving_account_id and not old.done
       and old.allocated_amount >= new.allocated_amount then return new; end if;
  end if;
  -- Serialize reservations for one account. A later withdrawal remains possible.
  perform 1 from public.money_accounts a where a.id=new.saving_account_id
    and a.owner_id=new.owner_id and not a.archived and a.kind <> 'loan' for update;
  if not found then raise exception 'Choose an active non-loan account you own'; end if;
  select greatest(0,b.balance) into strict available from public.money_balances b
    where b.account_id=new.saving_account_id;
  select coalesce(sum(g.allocated_amount),0) into reserved from public.goals g
    where g.owner_id=new.owner_id and g.saving_account_id=new.saving_account_id
    and g.id is distinct from new.id and not g.done and g.target_amount>0;
  if reserved+new.allocated_amount > available then
    raise exception 'The allocation exceeds the available balance. Refresh Money and reduce the amount.';
  end if;
  return new;
end $$;
drop trigger if exists wkab_check_allocation on public.goals;
create trigger wkab_check_allocation before insert or update on public.goals
for each row execute function public.wkab_check_allocation();
