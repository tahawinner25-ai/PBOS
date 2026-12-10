-- 0021: one row per Studio assistant request: the outcome only (ok or the failure code). It holds no request text, no
-- timeline and no media. The founder page counts them so a broken AI key or provider shows up as a number within minutes.
-- Written and read by the server only (service role).
create table public.studio_ai_runs (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid references public.creator_profile (id) on delete cascade,
  outcome     text not null check (outcome in ('ok', 'ai_unavailable', 'rate_limited', 'timeout', 'provider_error', 'bad_response', 'invalid_proposal', 'unsupported', 'bad_request', 'error')),
  created_at  timestamptz not null default now()
);
create index studio_ai_runs_created_idx on public.studio_ai_runs (created_at desc);
alter table public.studio_ai_runs enable row level security;
revoke all on public.studio_ai_runs from anon, authenticated;
