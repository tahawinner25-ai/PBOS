-- 0027: "Sign in with PBOS" (OAuth 2.1 with PKCE) for the MCP server used by Claude, ChatGPT and other AI apps.
-- Only SHA-256 hashes of codes and tokens are stored. Everything here is read and written by the server with the service
-- key: signed-in users get no direct access (they list and revoke connected apps through server actions).
create table public.oauth_clients (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 80),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 5),
  created_at    timestamptz not null default now()
);

create table public.oauth_codes (
  code_hash      text primary key check (char_length(code_hash) = 64),
  client_id      uuid not null references public.oauth_clients (id) on delete cascade,
  creator_id     uuid not null references public.creator_profile (id) on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null check (char_length(code_challenge) = 43),
  expires_at     timestamptz not null,
  used_at        timestamptz
);
create index oauth_codes_expires_idx on public.oauth_codes (expires_at);

create table public.oauth_tokens (
  id                 uuid primary key default gen_random_uuid(),
  creator_id         uuid not null references public.creator_profile (id) on delete cascade,
  client_id          uuid not null references public.oauth_clients (id) on delete cascade,
  access_hash        text not null unique check (char_length(access_hash) = 64),
  refresh_hash       text not null unique check (char_length(refresh_hash) = 64),
  access_expires_at  timestamptz not null,
  refresh_expires_at timestamptz not null,
  created_at         timestamptz not null default now(),
  last_used_at       timestamptz,
  revoked_at         timestamptz
);
create index oauth_tokens_creator_idx on public.oauth_tokens (creator_id, created_at desc);

alter table public.oauth_clients enable row level security;
alter table public.oauth_codes enable row level security;
alter table public.oauth_tokens enable row level security;
revoke all on public.oauth_clients, public.oauth_codes, public.oauth_tokens from anon, authenticated;
