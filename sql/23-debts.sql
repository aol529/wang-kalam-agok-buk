-- ============================================================
-- WANG' KALAM AGOK BUK — Debts
-- Run after 14-money-books-labels.sql. Safe to re-run.
--
-- Loans from lenders (Fuliza, M-Shwari, NCBA, Hustler Fund…) are
-- already Money accounts of kind 'loan'. These tables are for the
-- other debts: money lent to someone, or borrowed from someone.
--
-- money_debts: one debt each.
--   direction  'owe'  = I owe them;  'owed' = they owe me
--   who        the person or business
--   amount     how much it was (KES); more borrowed or lent later is a
--              payment row with kind 'more'
--   started_on / due_on (optional) / note / book (personal or business)
--   closed     ticked when settled (or written off); kept for the record
--   start_tx_id the Money line made when it began, if one was
-- money_debt_payments: what was paid back (kind 'pay') or added
--   (kind 'more'), with the day and an optional Money line (tx_id).
--
-- Money lines made for debts use source 'adjust': they move the
-- account's balance but aren't counted as spending or income.
-- Private like the rest: every row belongs to the signed-in user.
-- ============================================================

create table if not exists public.money_debts (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  direction   text not null default 'owe' check (direction in ('owe', 'owed')),
  who         text not null default '',
  amount      numeric not null default 0 check (amount >= 0),
  started_on  date not null default current_date,
  due_on      date,
  note        text not null default '',
  book        text not null default 'personal' check (book in ('personal', 'business')),
  closed      boolean not null default false,
  start_tx_id uuid references public.money_tx(id) on delete set null,
  sort        integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists money_debts_owner_idx on public.money_debts (owner_id, closed, due_on);

create table if not exists public.money_debt_payments (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  debt_id    uuid not null references public.money_debts(id) on delete cascade,
  kind       text not null default 'pay' check (kind in ('pay', 'more')),
  amount     numeric not null check (amount > 0),
  paid_on    date not null default current_date,
  note       text not null default '',
  tx_id      uuid references public.money_tx(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists money_debt_payments_debt_idx on public.money_debt_payments (debt_id, paid_on);

alter table public.money_debts enable row level security;
drop policy if exists "owner reads debts" on public.money_debts;
create policy "owner reads debts" on public.money_debts for select
  using (owner_id = auth.uid());
drop policy if exists "owner writes debts" on public.money_debts;
create policy "owner writes debts" on public.money_debts for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
revoke all on public.money_debts from anon;
grant select, insert, update, delete on public.money_debts to authenticated;

alter table public.money_debt_payments enable row level security;
drop policy if exists "owner reads debt payments" on public.money_debt_payments;
create policy "owner reads debt payments" on public.money_debt_payments for select
  using (owner_id = auth.uid());
-- A payment can only point at one of your own debts.
drop policy if exists "owner writes debt payments" on public.money_debt_payments;
create policy "owner writes debt payments" on public.money_debt_payments for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid()
    and exists (select 1 from public.money_debts d where d.id = debt_id and d.owner_id = auth.uid()));
revoke all on public.money_debt_payments from anon;
grant select, insert, update, delete on public.money_debt_payments to authenticated;
