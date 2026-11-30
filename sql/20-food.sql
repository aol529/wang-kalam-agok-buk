-- ============================================================
-- WANG' KALAM AGOK BUK — Food: your settings for the diet plan
-- Safe to re-run.
--
-- food_settings: one row per person. Which plan you follow (A, B or C from
-- js/food-guide.js), what Saturday and Sunday are (cheat or fast), and the
-- numbers the calories are worked out from. Private to you.
-- ============================================================

create table if not exists public.food_settings (
  owner_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  plan        text check (plan in ('A', 'B', 'C')),
  saturday    text not null default 'cheat' check (saturday in ('cheat', 'fast')),
  sunday      text not null default 'fast' check (sunday in ('cheat', 'fast')),
  weight_kg   numeric check (weight_kg > 0 and weight_kg < 400),
  height_cm   numeric check (height_cm > 0 and height_cm < 260),
  birth_year  integer check (birth_year between 1900 and 2100),
  sex         text check (sex in ('male', 'female')),
  activity    text not null default 'moderate' check (activity in ('light', 'moderate', 'active', 'very')),
  bed_time    text not null default '22:00',          -- HH:mm, for the bedtime tea reminder
  updated_at  timestamptz not null default now()
);

alter table public.food_settings enable row level security;
drop policy if exists "owner reads food_settings" on public.food_settings;
create policy "owner reads food_settings" on public.food_settings for select using (owner_id = (select auth.uid()));
drop policy if exists "owner writes food_settings" on public.food_settings;
create policy "owner writes food_settings" on public.food_settings for all
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.food_settings from anon;
grant select, insert, update, delete on public.food_settings to authenticated;
