-- 0024: optional time of day for agent tasks. Stored as a UTC hour (0-23); the app converts from the creator's local hour.
-- A task with no hour keeps the old behaviour (runs as soon as it is due, then every 24 hours / 7 days after the last run).
alter table public.agent_tasks add column run_hour smallint check (run_hour is null or run_hour between 0 and 23);
grant insert (run_hour) on public.agent_tasks to authenticated;
grant update (run_hour) on public.agent_tasks to authenticated;
