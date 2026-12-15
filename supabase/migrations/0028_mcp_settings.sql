-- 0028: per-creator switch for connected AI apps (Claude, ChatGPT). Off by default.
-- allow_confirm: a connected app may confirm (run) a waiting approval card after the creator said yes in that app's chat.
-- Read and written by the server with the service key only.
create table public.mcp_settings (
  creator_id    uuid primary key references public.creator_profile (id) on delete cascade,
  allow_confirm boolean not null default false,
  updated_at    timestamptz not null default now()
);
alter table public.mcp_settings enable row level security;
revoke all on public.mcp_settings from anon, authenticated;
