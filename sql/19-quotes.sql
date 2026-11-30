-- Quotes you keep: words, a picture of them (a screenshot, a page, a poster), or both.
-- The newest shows on Today; the Journal shows one each day as the quote of the day.
-- Pictures go in the private "quotes" bucket under <user id>/….
-- Run once in the Supabase SQL editor. Safe to run again.

create table if not exists public.quotes (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text       text not null default '',
  by_whom    text not null default '',   -- who said or wrote it
  source     text not null default '',   -- the book, talk or place it came from
  note       text not null default '',   -- why it matters to you
  image_path text not null default '',   -- in the quotes bucket
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quotes_owner_created_idx on public.quotes (owner_id, created_at desc);

alter table public.quotes enable row level security;
drop policy if exists "owner reads quotes" on public.quotes;
create policy "owner reads quotes" on public.quotes for select
  using (owner_id = auth.uid());
drop policy if exists "owner writes quotes" on public.quotes;
create policy "owner writes quotes" on public.quotes for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
revoke all on public.quotes from anon;
grant select, insert, update, delete on public.quotes to authenticated;

-- ---------------- Quotes bucket (private) ----------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quotes', 'quotes', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "quotes: owner reads" on storage.objects;
create policy "quotes: owner reads" on storage.objects for select to authenticated
  using (bucket_id = 'quotes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "quotes: owner uploads" on storage.objects;
create policy "quotes: owner uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'quotes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "quotes: owner updates" on storage.objects;
create policy "quotes: owner updates" on storage.objects for update to authenticated
  using (bucket_id = 'quotes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "quotes: owner deletes" on storage.objects;
create policy "quotes: owner deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'quotes' and (storage.foldername(name))[1] = auth.uid()::text);
