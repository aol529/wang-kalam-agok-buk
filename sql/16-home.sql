-- ============================================================
-- WANG' KALAM AGOK BUK — Home
-- Run after 15-shopping.sql. Safe to re-run.
--
-- Running the house, in one tab:
--   home_chores       repeating housework: every N days, next due, last done, who
--   home_upkeep       maintenance (water filter, gas, generator service...) on an interval
--   home_upkeep_log   each time it was done, with the cost and who did it
--   home_pantry       what's in the house: how much, where, when it runs low or expires
--   home_contacts     plumber, landlord, electrician, fundi...
--   home_docs         warranties, receipts, manuals, contracts, with an expiry date;
--                     the file lives in the private "home-docs" bucket under <user id>/…
-- Private like the rest: every row belongs to the signed-in user.
-- ============================================================

create table if not exists public.home_contacts (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null default '',
  role       text not null default '',
  phone      text not null default '',
  email      text not null default '',
  address    text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.home_chores (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null default '',
  every_days integer check (every_days is null or every_days between 1 and 3650),  -- null = once
  next_due   date,                                     -- null = done (a one-off)
  last_done  date,
  who        text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.home_upkeep (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null default '',
  location   text not null default '',
  every_days integer check (every_days is null or every_days between 1 and 3650),
  next_due   date,
  last_done  date,
  contact_id uuid references public.home_contacts(id) on delete set null,
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.home_upkeep_log (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id    uuid not null references public.home_upkeep(id) on delete cascade,
  done_on    date not null default current_date,
  cost       numeric,
  by_whom    text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.home_pantry (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null default '',
  category   text not null default '',
  location   text not null default '',
  qty        numeric not null default 0,
  unit       text not null default '',
  low_at     numeric,                                   -- at or below this, it's running low
  expires_on date,
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.home_docs (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title      text not null default '',
  kind       text not null default 'other' check (kind in ('warranty','receipt','manual','contract','other')),
  expires_on date,
  file_path  text not null default '',                  -- in the home-docs bucket
  file_name  text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists home_chores_owner_idx  on public.home_chores (owner_id, next_due);
create index if not exists home_upkeep_owner_idx  on public.home_upkeep (owner_id, next_due);
create index if not exists home_upkeep_log_idx    on public.home_upkeep_log (owner_id, item_id, done_on);
create index if not exists home_pantry_owner_idx  on public.home_pantry (owner_id, name);
create index if not exists home_contacts_owner_idx on public.home_contacts (owner_id, name);
create index if not exists home_docs_owner_idx    on public.home_docs (owner_id, expires_on);

do $$
declare t text;
begin
  foreach t in array array['home_contacts','home_chores','home_upkeep','home_upkeep_log','home_pantry','home_docs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner reads %s" on public.%I', t, t);
    execute format('create policy "owner reads %s" on public.%I for select using (owner_id = auth.uid())', t, t);
    execute format('drop policy if exists "owner writes %s" on public.%I', t, t);
    execute format('create policy "owner writes %s" on public.%I for all using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t, t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------------- Documents bucket (private) ----------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('home-docs', 'home-docs', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "home-docs: owner reads" on storage.objects;
create policy "home-docs: owner reads" on storage.objects for select to authenticated
  using (bucket_id = 'home-docs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "home-docs: owner uploads" on storage.objects;
create policy "home-docs: owner uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'home-docs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "home-docs: owner updates" on storage.objects;
create policy "home-docs: owner updates" on storage.objects for update to authenticated
  using (bucket_id = 'home-docs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "home-docs: owner deletes" on storage.objects;
create policy "home-docs: owner deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'home-docs' and (storage.foldername(name))[1] = auth.uid()::text);
