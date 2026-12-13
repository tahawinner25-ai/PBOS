import { cronAuthorized } from '@/lib/server/cron-auth';
import { json } from '@/lib/server/http';
import { beat } from '@/lib/server/heartbeat';
import { createAdminClient } from '@/lib/supabase/admin';
import { runDueTasks } from '@/lib/server/agent-task-runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Scheduler entry point: works through the due agent tasks (see src/lib/server/agent-task-runner.ts). */
async function handle(request: Request) {
  if (!cronAuthorized(request)) return json({ error: 'unauthorized' }, 401);
  const admin = createAdminClient();
  if (admin) await beat(admin, 'agent-tasks');
  const r = await runDueTasks({ many: true });
  if (r.reason === 'service key missing' || r.reason === 'ai not configured') return json({ ok: false, reason: r.reason }, 503);
  if (r.reason === 'list failed') return json({ ok: false }, 500);
  return json({ ok: true, ran: r.ran });
}
export const GET = handle;
export const POST = handle;
