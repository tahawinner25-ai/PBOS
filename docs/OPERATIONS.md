# Operations: limits, monitoring, backups, load

What protects PBOS in production, what is free, and what only you can switch on.

## Limits and spending caps (all free to run)
| Layer | Where | Default |
|---|---|---|
| Per-minute limits on every sensitive action and API route | `src/lib/server/rate-limit.ts` (per server instance, best effort) | varies |
| Per-creator daily allowance: images, scene pictures, agent runs, searches, emails | `bump_api_usage` (atomic, in the database) | images 20, scene pictures 30 (`VIDEO_IMAGE_DAILY_LIMIT`) |
| **Shared daily ceiling across all creators** for images and agent runs | `src/lib/server/budget.ts` | **3000 units per UTC day**, `PBOS_GLOBAL_DAILY_LIMIT` (0 turns it off) |
| Upload size | 50 MB per file, enforced in the app and by the storage bucket | fixed |
| Double-click / retry protection | same content within 4 s is saved once (ideas, deals, invoices, posts) | fixed |

Nothing in PBOS takes payments or subscriptions, so there is nothing to duplicate there. To cap spending on a paid AI key, set a monthly budget in that provider's dashboard as well: it is the only hard stop.

## Uptime monitoring (free)
`/api/health` answers 200 when the app and database respond and 503 when the database does not. `.github/workflows/uptime.yml` calls it every 10 minutes using the `PBOS_URL` secret and fails (GitHub emails you) after three failed tries. Optional second opinion: UptimeRobot's free plan, pointed at `https://your-domain/api/health`.

## Error logging
Server errors are written to Vercel runtime logs (Vercel dashboard > project > Logs, or the Vercel MCP `get_runtime_errors`). Provider failures are also written to the `integration_events` table (secrets are blocked by a database constraint). There is no third-party error tracker: Sentry's free plan can be added later if you want alerts by email.

## Load test (simultaneous visitors)
```
node scripts/load-test.mjs https://your-domain 25 20
```
Runs 25 parallel visitors for 20 seconds against public pages only and prints requests per second, errors and p50/p95/p99 latency. It exits non-zero if more than 1% fail. Signed-in pages need a login and are not covered. Record the result in `docs/PRELAUNCH.md`.

## Backups and restore test
Supabase's free plan does not give you downloadable backups, so take your own:
1. `SUPABASE_DB_URL='postgresql://…session pooler…' ./scripts/backup-db.sh` (needs `pg_dump` 15+). It checks the file is readable.
2. **Restore test (do this once, before trusting the backup):** create a second free Supabase project, then
   `pg_restore --no-owner --no-privileges --dbname "<second project URL>" backups/pbos-….dump`
   and check that row counts in `creator_profile`, `ideas`, `deals` match the original. Then delete the second project.
3. Run the backup weekly and keep the last few copies somewhere private (the file holds user data and encrypted tokens). Never commit it: `backups/` is git-ignored.

`npm run test:restore` repeats the backup and restore on a throwaway local database (no production data).
Not yet done: a restore of the real data has not been run (it needs a database password and a second project that only you can create).

## Background agent (goal + "Prepare" mode)

Creators set a goal on the Agent page and may switch the agent to **Prepare**. About once a day (`RUN_EVERY_HOURS` in
`src/lib/agent/autopilot.ts`) the scheduled job `/api/cron/agent-autopilot` (every 10 minutes from
`.github/workflows/cron.yml`, one creator per call, `CRON_SECRET` required) runs the PBOS Agent for that creator and
stores a report in `agent_autopilot_runs`, shown in the Inbox on the Agent page.

- A background run may use only the tools in `HEADLESS_TOOLS`: reads, web search, and tools that create new private
  records (ideas, scripts, hook variants, unapproved publish drafts, images, text drafts). It cannot post, email, change an
  existing record, render video or read the inbox.
- It uses the service role through `runAsCreator` (`src/lib/headless-context.ts`); every action it calls already filters
  by the creator's id. Runs count against the plan's agent allowance and the global daily budget.
- The creator can pause or turn it off at any time. Level `autopilot` (posting on its own) does not exist yet.
- Tasks: creators can also hand the agent one-off or daily/weekly tasks (Agent page > Tasks for your agent). `/api/cron/agent-tasks` runs one due task per call (same 10-minute schedule) with the tools in `TASK_TOOLS` (`src/lib/agent/tasks.ts`): reads, new private records, and approval cards for changes, emails and posts. It never sends, posts or changes anything itself. Max 10 active tasks per creator; each run uses one agent request. Needs migration `0022_agent_tasks.sql`. A task can have a time of day (stored as a UTC hour in `run_hour`, migration `0024_agent_task_hour.sql`); it runs at the first scheduler check after that hour, so the daily Vercel cron alone makes it late. A run stopped by the plan allowance says so in its report and links to Billing.
- Needs migration `0017_agent_autopilot.sql`, `SUPABASE_SERVICE_ROLE_KEY`, an AI key and the GitHub secrets `PBOS_URL` and `CRON_SECRET`.

## A steadier schedule with Supabase (optional, untested)

GitHub's scheduler can run late and skip runs. If background runs feel slow, Supabase can call the same endpoints every minute
with `pg_cron` and `pg_net` (turn both on under Database > Extensions). In the Supabase SQL editor, replace the two placeholders
yourself (the secret is the same value as `CRON_SECRET` in Vercel; do not paste it anywhere else):

```sql
select vault.create_secret('<your site address, no trailing slash>', 'pbos_url');
select vault.create_secret('<your CRON_SECRET value>', 'pbos_cron_secret');

select cron.schedule('pbos-agent-tasks', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'pbos_url') || '/api/cron/agent-tasks',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'pbos_cron_secret')),
    timeout_milliseconds := 5000);
$$);
```

Repeat with `agent-autopilot` (every 10 minutes: `'*/10 * * * *'`), `publish` and `sweep` (every 5 minutes). `pg_net` stops waiting after
5 seconds, so confirm in the Agent page that a task started this way still finishes its report. If it does not, keep the GitHub schedule.
