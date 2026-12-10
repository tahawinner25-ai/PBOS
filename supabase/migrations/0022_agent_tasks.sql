-- 0022: tasks the creator hands to the agent ("every Monday draft 3 hooks for my best format").
-- A background worker runs a due task with the same safe tool set as other background runs: it can read, make new private
-- records and QUEUE changes for approval. It never sends, posts or changes anything by itself.
-- The signed-in role manages its own tasks (text, repeat, status, next run). Run bookkeeping is written by the server only.

create table public.agent_tasks (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null references public.creator_profile (id) on delete cascade,
  instruction  text not null check (char_length(instruction) between 5 and 500),
  repeat       text not null default 'once' check (repeat in ('once', 'daily', 'weekly')),
  status       text not null default 'active' check (status in ('active', 'paused', 'finished')),
  next_run_at  timestamptz,
  last_run_at  timestamptz,
  last_status  text check (last_status is null or last_status in ('done', 'stopped', 'failed')),
  last_report  text not null default '' check (char_length(last_report) <= 2400),
  last_made    integer not null default 0 check (last_made >= 0),
  created_at   timestamptz not null default now()
);
create index agent_tasks_due_idx on public.agent_tasks (next_run_at) where status = 'active';
create index agent_tasks_creator_idx on public.agent_tasks (creator_id, created_at desc);

alter table public.agent_tasks enable row level security;
revoke all on public.agent_tasks from anon, authenticated;
grant select, delete on public.agent_tasks to authenticated;
grant insert (creator_id, instruction, repeat, status, next_run_at) on public.agent_tasks to authenticated;
grant update (instruction, repeat, status, next_run_at) on public.agent_tasks to authenticated;

create policy agent_tasks_select on public.agent_tasks for select to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_tasks_insert on public.agent_tasks for insert to authenticated
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_tasks_update on public.agent_tasks for update to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')))
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_tasks_delete on public.agent_tasks for delete to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
