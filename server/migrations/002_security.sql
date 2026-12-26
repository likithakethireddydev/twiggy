-- Logging out ends the session on the server too. Rows are dropped once the session would have expired anyway.
create table revoked_sessions (
  jti        uuid primary key,
  expires_at timestamptz not null
);
alter table revoked_sessions enable row level security;

-- These let the hourly clean-up find expired throwaway accounts without reading whole tables.
create index on users (created_at) where is_eval;
create index on mcp_tokens (expires_at);
create index on confirmations (user_id);
