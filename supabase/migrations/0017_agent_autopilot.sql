-- 0017: agent goal and "prepare" mode (the agent works in the background, everything waits for the creator).
--
-- agent_autopilot      : one row per creator. Their goal in their own words, the autonomy level and a pause switch.
--                        Levels: 'off' (default, nothing runs) and 'prepare' (a scheduled run makes ideas, scripts, drafts and
--                        images and writes a report; it never posts, emails or changes anything that exists).
-- agent_autopilot_runs : the report each scheduled run leaves, shown in the Agent page Inbox.
--
-- The signed-in role may read and edit its own settings (goal, level, paused). The run bookkeeping columns and the run
-- reports are written only by the server (service role).

create table public.agent_autopilot (
  creator_id      uuid primary key references public.creator_profile (id) on delete cascade,
  goal            text not null default '' check (char_length(goal) <= 600),
  level           text not null default 'off' check (level in ('off', 'prepare')),
  paused          boolean not null default false,
  last_run_at     timestamptz,
  last_run_status text check (last_run_status is null or char_length(last_run_status) <= 40),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index agent_autopilot_due_idx on public.agent_autopilot (last_run_at nulls first) where level = 'prepare' and not paused;

create table public.agent_autopilot_runs (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.creator_profile (id) on delete cascade,
  run_id      uuid not null,
  status      text not null check (status in ('done', 'stopped', 'failed')),
  report      text not null default '' check (char_length(report) <= 2400),
  made        integer not null default 0 check (made >= 0),
  created_at  timestamptz not null default now()
);
create index agent_autopilot_runs_creator_idx on public.agent_autopilot_runs (creator_id, created_at desc);

alter table public.agent_autopilot enable row level security;
alter table public.agent_autopilot_runs enable row level security;

revoke all on public.agent_autopilot from anon, authenticated;
revoke all on public.agent_autopilot_runs from anon, authenticated;
grant select on public.agent_autopilot to authenticated;
grant insert (creator_id, goal, level, paused) on public.agent_autopilot to authenticated;
grant update (goal, level, paused, updated_at) on public.agent_autopilot to authenticated;
grant select on public.agent_autopilot_runs to authenticated;

create policy agent_autopilot_select on public.agent_autopilot
  for select to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_autopilot_insert on public.agent_autopilot
  for insert to authenticated
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_autopilot_update on public.agent_autopilot
  for update to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')))
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));

create policy agent_autopilot_runs_select on public.agent_autopilot_runs
  for select to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
