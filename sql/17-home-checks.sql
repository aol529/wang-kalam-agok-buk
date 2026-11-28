-- ============================================================
-- WANG' KALAM AGOK BUK — Home: the fundamentals checklists
-- Run after 16-home.sql. Safe to re-run.
--
-- home_checks: which items on Home's Guide checklists (js/home-guide.js)
-- are ticked as "have it". One row per ticked item; unticking deletes it.
-- Items that became a Home line (a chore, upkeep, pantry item, paper or
-- contact) count as done by themselves and need no row here.
-- ============================================================

create table if not exists public.home_checks (
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key        text not null,                    -- "<list key>.<item key>", e.g. "safety.torch"
  done_on    date not null default current_date,
  created_at timestamptz not null default now(),
  primary key (owner_id, key)
);

alter table public.home_checks enable row level security;
drop policy if exists "owner reads home_checks" on public.home_checks;
create policy "owner reads home_checks" on public.home_checks for select using (owner_id = auth.uid());
drop policy if exists "owner writes home_checks" on public.home_checks;
create policy "owner writes home_checks" on public.home_checks for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke all on public.home_checks from anon;
grant select, insert, update, delete on public.home_checks to authenticated;
