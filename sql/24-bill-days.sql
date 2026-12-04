-- ============================================================
-- WANG' KALAM AGOK BUK — Bill days
-- Run after 07-budget.sql. Safe to re-run.
--
-- budget_items.due_day: the day of the month a monthly item (a bill:
-- rent, KPLC, internet…) is due, 1–31; empty = no set day. Days past the
-- month's end mean its last day. Today, the morning nudge and the app
-- show bills due in the next three days, or late and still unpaid.
-- ============================================================

alter table public.budget_items add column if not exists due_day smallint;
alter table public.budget_items drop constraint if exists budget_items_due_day_check;
alter table public.budget_items add constraint budget_items_due_day_check check (due_day is null or due_day between 1 and 31);
