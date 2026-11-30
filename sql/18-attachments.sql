-- Pictures on anything you write: journal entries and letters, goals, Days-without
-- notes, Money lines, Wishlist / Shopping items and Home items.
--
-- attachments: one row per picture. kind names what it belongs to, ref is that
-- thing's id (entries, goals, timers, money lines, list and home items all have one).
-- The file lives in the private "attachments" bucket under <user id>/<kind>/<ref>/….
-- Run once in the Supabase SQL editor. Safe to run again.

create table if not exists public.attachments (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text not null,                -- entry, goal, timer, money, wish, shop, home-chores, home-upkeep …
  ref        text not null,                -- the id of the thing it belongs to
  path       text not null,                -- in the attachments bucket
  created_at timestamptz not null default now()
);
create index if not exists attachments_owner_ref_idx on public.attachments (owner_id, kind, ref);

alter table public.attachments enable row level security;
drop policy if exists "owner reads attachments" on public.attachments;
create policy "owner reads attachments" on public.attachments for select
  using (owner_id = auth.uid());
drop policy if exists "owner writes attachments" on public.attachments;
create policy "owner writes attachments" on public.attachments for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
revoke all on public.attachments from anon;
grant select, insert, update, delete on public.attachments to authenticated;

-- ---------------- Attachments bucket (private) ----------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "attachments: owner reads" on storage.objects;
create policy "attachments: owner reads" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "attachments: owner uploads" on storage.objects;
create policy "attachments: owner uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "attachments: owner updates" on storage.objects;
create policy "attachments: owner updates" on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "attachments: owner deletes" on storage.objects;
create policy "attachments: owner deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
