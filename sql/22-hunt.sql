-- ============================================================
-- WANG' KALAM AGOK BUK — Hunt: your quote-hunting settings
-- Safe to re-run.
--
-- hunt_settings: one row per person, shared by the website and the app.
-- settings holds what the Hunt settings form saves (authors, topics,
-- keywords, words to avoid, length, sources, colour, font, position, the
-- phone's wallpaper choices) and "banned": the quotes marked "Not for me".
-- Your photos for the wallpaper stay on the phone.
-- ============================================================

create table if not exists public.hunt_settings (
  owner_id   uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  settings   jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.hunt_settings enable row level security;
drop policy if exists "owner reads hunt_settings" on public.hunt_settings;
create policy "owner reads hunt_settings" on public.hunt_settings for select using (owner_id = (select auth.uid()));
drop policy if exists "owner writes hunt_settings" on public.hunt_settings;
create policy "owner writes hunt_settings" on public.hunt_settings for all
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.hunt_settings from anon;
grant select, insert, update, delete on public.hunt_settings to authenticated;
