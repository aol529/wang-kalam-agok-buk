-- ============================================================
-- WANG' KALAM AGOK BUK — Savings goals
-- Run after 13-money.sql. Safe to re-run.
--
-- A Vision goal can be saved towards: target_amount (KES) and the Money
-- account it's kept in (saving_account_id, e.g. M-Shwari or a savings
-- account). The board shows how far along it is from that account's real
-- balance, and when it should be reached at the pace of the last 90 days.
-- ============================================================

alter table public.goals add column if not exists target_amount numeric;
alter table public.goals drop constraint if exists goals_target_amount_check;
alter table public.goals add constraint goals_target_amount_check check (target_amount is null or target_amount >= 0);
alter table public.goals add column if not exists saving_account_id uuid references public.money_accounts(id) on delete set null;
