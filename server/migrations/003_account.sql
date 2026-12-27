-- A forgotten password: the link's secret is stored only as a hash, works once and expires.
create table password_resets (
  token_hash text primary key,
  user_id    uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on password_resets (user_id);
alter table password_resets enable row level security;

-- Every session names the version it was made under. Raising the number signs the account out everywhere at once.
-- Sessions from before this change carry no number, which counts as 0, so nobody is signed out by the update.
alter table users add column session_version integer not null default 0;
