-- 0026: when a scheduled job last reached the app, so the Agent page can show whether background checks are alive.
-- Written only by the server with the service key. Readable by signed-in users: it holds a name and a time, nothing else.
create table public.scheduler_heartbeat (
  name     text primary key check (char_length(name) between 1 and 60),
  last_at  timestamptz not null default now()
);
alter table public.scheduler_heartbeat enable row level security;
revoke all on public.scheduler_heartbeat from anon, authenticated;
grant select on public.scheduler_heartbeat to authenticated;
create policy scheduler_heartbeat_select on public.scheduler_heartbeat for select to authenticated using (true);
