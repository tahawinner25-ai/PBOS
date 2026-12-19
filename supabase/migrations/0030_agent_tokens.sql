-- 0030: personal access tokens, so a script or an AI agent that cannot do the browser sign-in can use the PBOS MCP server.
-- Same scope and allow-list as the OAuth tokens. Only the SHA-256 hash is stored; the token itself is shown once.
-- Server-only: signed-in users create and revoke tokens through server actions, never through direct table access.
create table public.agent_tokens (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null references public.creator_profile (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  token_hash   text not null unique check (char_length(token_hash) = 64),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index agent_tokens_creator_idx on public.agent_tokens (creator_id, created_at desc);
alter table public.agent_tokens enable row level security;
revoke all on public.agent_tokens from anon, authenticated;
