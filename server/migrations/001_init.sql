-- Twiggy schema. Money is stored in whole rupees, exactly as in the dataset.

create table users (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (email = lower(email)),
  password_hash text,                       -- null for eval users: they can never log in
  name          text not null,
  is_eval       boolean not null default false,
  created_at    timestamptz not null default now()
);

create table profiles (
  user_id      uuid primary key references users(id) on delete cascade,
  diet         text not null default 'nonveg' check (diet in ('veg','jain','eggetarian','nonveg')),
  allergens    text[] not null default '{}',
  city         text not null,
  address_line text not null,
  lat          double precision not null,
  lng          double precision not null,
  budget       integer check (budget is null or budget > 0),
  onboarded    boolean not null default false,
  updated_at   timestamptz not null default now()
);

create table mcp_tokens (
  id           uuid primary key,            -- the JWT's jti
  user_id      uuid not null references users(id) on delete cascade,
  label        text not null,
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index on mcp_tokens (user_id);

create table restaurants (
  id          text primary key,
  name        text not null,
  city        text not null,
  cuisine     text not null,
  description text not null,                -- UNTRUSTED. Kept verbatim; only ever served through sanitiseDescription()
  lat         double precision not null,
  lng         double precision not null,
  rating      numeric(2,1) not null,
  open_hours  text not null,
  is_open     boolean not null,
  price_band  smallint not null check (price_band between 1 and 4)
);
create index on restaurants (city, cuisine);

create table dishes (
  id            text primary key,
  restaurant_id text not null references restaurants(id) on delete cascade,
  name          text not null,
  veg_type      text not null check (veg_type in ('veg','egg','nonveg')),
  jain_friendly boolean not null,
  spice_level   smallint not null check (spice_level between 0 and 5),
  allergens     text[] not null default '{}',
  price         integer not null check (price > 0),
  prep_minutes  integer not null check (prep_minutes > 0),
  rating        numeric(2,1) not null
);
create index on dishes (restaurant_id);

-- One live cart per user. `version` moves on every change and is what confirmations are bound to.
create table carts (
  user_id       uuid primary key references users(id) on delete cascade,
  restaurant_id text references restaurants(id),
  version       integer not null default 0,
  updated_at    timestamptz not null default now()
);

create table cart_items (
  user_id      uuid not null references carts(user_id) on delete cascade,
  dish_id      text not null references dishes(id),
  quantity     integer not null check (quantity between 1 and 20),
  contributors jsonb not null default '{}', -- group orders: { "Asha": 2 }
  added_at     timestamptz not null default clock_timestamp(),
  primary key (user_id, dish_id)
);

create table confirmations (
  id            text primary key,
  user_id       uuid not null references users(id) on delete cascade,
  cart_version  integer not null,
  cart_hash     text not null,
  total         integer not null,
  stage         text not null check (stage in ('standard','extra')),
  extra_reasons text[] not null default '{}',
  expires_at    timestamptz not null,
  consumed_at   timestamptz,
  invalidated_at timestamptz,
  created_at    timestamptz not null default now()
);
create index on confirmations (user_id) where consumed_at is null and invalidated_at is null;

create table orders (
  id              text primary key,
  user_id         uuid not null references users(id) on delete cascade,
  restaurant_id   text not null references restaurants(id),
  confirmation_id text not null unique references confirmations(id), -- one confirmation, at most one order
  status          text not null default 'PLACED'
                  check (status in ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
  total           integer not null,
  address_line    text not null,
  city            text not null,
  lat             double precision not null,
  lng             double precision not null,
  eta_minutes     integer not null,
  placed_at       timestamptz not null default now(),
  next_status_at  timestamptz
);
create index on orders (user_id, placed_at desc);
create index on orders (next_status_at) where next_status_at is not null;

create table order_items (
  order_id     text not null references orders(id) on delete cascade,
  dish_id      text not null references dishes(id),
  name         text not null,               -- snapshot, so history survives menu edits
  unit_price   integer not null,
  quantity     integer not null,
  contributors jsonb not null default '{}',
  primary key (order_id, dish_id)
);

create table order_events (
  id       bigint generated always as identity primary key,
  order_id text not null references orders(id) on delete cascade,
  status   text not null,
  at       timestamptz not null default now()
);
create index on order_events (order_id, id);

create table conversations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  title      text not null default 'New chat',
  state      jsonb not null default '{}',   -- constraints, pending confirmation, last dishes shown
  updated_at timestamptz not null default now()
);
create index on conversations (user_id, updated_at desc);

create table messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references conversations(id) on delete cascade,
  role            text not null check (role in ('user','assistant')),
  content         text not null,
  parts           jsonb not null default '[]', -- tool traces and cards, for redisplay
  created_at      timestamptz not null default now()
);
create index on messages (conversation_id, id);

create table group_links (
  token_hash text primary key,              -- only the hash is stored; the link itself is the secret
  user_id    uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  closed_at  timestamptz,
  created_at timestamptz not null default now()
);
create index on group_links (user_id);

-- Supabase exposes the public schema over PostgREST. RLS on with no policies means the
-- anon/authenticated keys can read nothing; only this server's own connection can.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
