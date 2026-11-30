-- ============================================================
-- WANG' KALAM AGOK BUK — Food: your food list, with prices
-- Run after 20-food.sql. Safe to re-run (it won't add a food twice).
--
-- food_items: the foods from the diet plan, in your own categories, with
-- a price you can add later (KES, per the unit you give: kg, bunch, piece…).
-- Food → Foods shows them; “+ Shop” puts one on the Shopping list with its price.
-- ============================================================

create table if not exists public.food_items (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category   text not null default '',
  name       text not null,
  price      numeric check (price >= 0),
  unit       text not null default '',              -- what the price is for: kg, bunch, piece, litre…
  note       text not null default '',
  sort       integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, category, name)
);
create index if not exists food_items_owner_idx on public.food_items (owner_id, sort);

alter table public.food_items enable row level security;
drop policy if exists "owner reads food_items" on public.food_items;
create policy "owner reads food_items" on public.food_items for select using (owner_id = (select auth.uid()));
drop policy if exists "owner writes food_items" on public.food_items;
create policy "owner writes food_items" on public.food_items for all
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.food_items from anon;
grant select, insert, update, delete on public.food_items to authenticated;

-- The list, for the site's one account (the SQL editor has no signed-in user,
-- so this picks the account; it does nothing if there's more than one).
insert into public.food_items (owner_id, category, name, sort)
select u.id, v.category, v.name, v.sort
from (values
  ('Fruits', 'Bananas', 0),
  ('Fruits', 'Apples', 1),
  ('Fruits', 'Pears', 2),
  ('Fruits', 'Peaches', 3),
  ('Fruits', 'Mangoes', 4),
  ('Fruits', 'Lemons', 5),
  ('Fruits', 'Limes', 6),
  ('Fruits', 'Papaya', 7),
  ('Fruits', 'Soursop', 8),
  ('Fruits', 'Passion fruit', 9),
  ('Fruits', 'Avocado', 10),
  ('Veggies', 'Spinach', 100),
  ('Veggies', 'Kale', 101),
  ('Veggies', 'Lettuce', 102),
  ('Veggies', 'Cucumber', 103),
  ('Veggies', 'Cauliflower', 104),
  ('Veggies', 'Broccoli', 105),
  ('Veggies', 'Tomatoes', 106),
  ('Veggies', 'Celery', 107),
  ('Veggies', 'Cabbage', 108),
  ('Veggies', 'Bell peppers', 109),
  ('Veggies', 'Onions', 110),
  ('Veggies', 'Okra', 111),
  ('Veggies', 'Mushrooms', 112),
  ('Veggies', 'Cayenne pepper', 113),
  ('Whole grains', 'Oats', 200),
  ('Whole grains', 'Millet', 201),
  ('Whole grains', 'Brown rice', 202),
  ('Whole grains', 'Basmati rice', 203),
  ('Whole grains', 'Pishori rice', 204),
  ('Whole grains', 'Maize', 205),
  ('Nuts', 'Almonds', 300),
  ('Nuts', 'Cashews', 301),
  ('Nuts', 'Peanuts', 302),
  ('Nuts', 'Hazelnuts', 303),
  ('Nuts', 'Pistachios', 304),
  ('Nuts', 'Walnuts', 305),
  ('Nuts', 'Macadamia', 306),
  ('Dried fruit', 'Dates', 400),
  ('Dried fruit', 'Raisins', 401),
  ('Dried fruit', 'Figs', 402),
  ('Dried fruit', 'Apricots', 403),
  ('Dried fruit', 'Prunes', 404),
  ('Roots', 'Irish potatoes', 500),
  ('Roots', 'Sweet potatoes', 501),
  ('Roots', 'Yams', 502),
  ('Roots', 'Cassava', 503),
  ('Roots', 'Carrots', 504),
  ('Legumes', 'Kidney beans', 600),
  ('Legumes', 'Garbanzo beans (chickpeas)', 601),
  ('Legumes', 'Black beans', 602),
  ('Legumes', 'Black-eyed peas', 603),
  ('Legumes', 'Red lentils', 604),
  ('Legumes', 'Green lentils', 605),
  ('Legumes', 'Green peas', 606),
  ('Seeds', 'Sesame seeds', 700),
  ('Seeds', 'Pumpkin seeds', 701),
  ('Seeds', 'Chia seeds', 702),
  ('Seeds', 'Flax seeds', 703),
  ('Seeds', 'Sunflower seeds', 704),
  ('Plant based milk', 'Soy milk', 800),
  ('Plant based milk', 'Coconut milk', 801),
  ('Plant based milk', 'Almond milk', 802),
  ('Plant based milk', 'Cashew milk', 803),
  ('Plant based milk', 'Oat milk', 804),
  ('Oil to use in salad', 'Olive oil', 900),
  ('Oil to use in salad', 'Coconut oil', 901),
  ('Oil to use in salad', 'Avocado oil', 902),
  ('Oil to use in salad', 'Sesame oil', 903),
  ('Salt', 'Himalayan pink salt', 1000),
  ('Salt', 'Sea salt', 1001),
  ('Salt', 'Iodized salt', 1002),
  ('Herbs, spices and condiments', 'Parsley', 1100),
  ('Herbs, spices and condiments', 'Cilantro', 1101),
  ('Herbs, spices and condiments', 'Paprika', 1102),
  ('Herbs, spices and condiments', 'Coriander', 1103),
  ('Herbs, spices and condiments', 'Cinnamon', 1104),
  ('Sweetener', 'Stevia', 1200),
  ('Sweetener', 'Jaggery', 1201),
  ('Sweetener', 'Honey', 1202)
) as v(category, name, sort)
cross join (select id from auth.users) u
where (select count(*) from auth.users) = 1
on conflict (owner_id, category, name) do nothing;
