-- ============================================================
-- WANG' KALAM AGOK BUK — Shopping list
-- Run after 14-money-books-labels.sql. Safe to re-run.
--
-- shopping_items: the running shopping list, one line each: what to
-- buy, how many (free text: "2 kg", "1 pack"), roughly what it costs
-- (KES, empty = not priced) and a note. got is ticked in the shop;
-- got_on is the day. Ticked lines can go back on the list next time.
-- Private like the rest: every row belongs to the signed-in user.
-- ============================================================

create table if not exists public.shopping_items (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null default '',
  qty        text not null default '',
  price      numeric,
  note       text not null default '',
  got        boolean not null default false,
  got_on     date,
  sort       integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shopping_items_owner_idx on public.shopping_items (owner_id, got, sort);

alter table public.shopping_items enable row level security;
drop policy if exists "owner reads shopping" on public.shopping_items;
create policy "owner reads shopping" on public.shopping_items for select
  using (owner_id = auth.uid());
drop policy if exists "owner writes shopping" on public.shopping_items;
create policy "owner writes shopping" on public.shopping_items for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
revoke all on public.shopping_items from anon;
grant select, insert, update, delete on public.shopping_items to authenticated;
