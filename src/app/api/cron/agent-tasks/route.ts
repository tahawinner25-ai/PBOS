import { randomUUID } from 'node:crypto';
import { agentSystem } from '@/lib/agent/agent-prompt';
import { runAgent } from '@/lib/agent/runner';
import { nextRunAfter, taskMessage, TASK_TOOLS, isRepeat } from '@/lib/agent/tasks';
import { runAsCreator } from '@/lib/headless-context';
import { aiReady, makeToolLlm, makeWebSearch } from '@/lib/server/ai';
import { checkAllowance } from '@/lib/server/allowance';
import { createActionStore } from '@/lib/server/agent-log';
import { buildRuntimeTools, dataNumbersFor } from '@/lib/server/agent-tools';
import { underGlobalLimit } from '@/lib/server/budget';
import { cronAuthorized } from '@/lib/server/cron-auth';
import { loadAgentData } from '@/lib/server/data';
import { json } from '@/lib/server/http';
import { createAdminClient } from '@/lib/supabase/admin';
import type { CreatorContext } from '@/lib/auth';
import type { CreatorProfile } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Runs ONE due task the creator handed to the agent. Same safety as other background runs: tools come from TASK_TOOLS,
 * 'change' tools only queue approval cards, every call counts against the plan's agent allowance, and the task text and
 * report are never logged. A recurring task is rescheduled when it is claimed, so an overlapping call cannot run it twice.
 */
async function handle(request: Request) {
  if (!cronAuthorized(request)) return json({ error: 'unauthorized' }, 401);
  const admin = createAdminClient();
  if (!admin) return json({ ok: false, reason: 'service key missing' }, 503);
  if (!aiReady()) return json({ ok: false, reason: 'ai not configured' }, 503);
  if (!(await underGlobalLimit(admin))) return json({ ok: true, ran: 0, reason: 'global limit' });

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const due = await admin.from('agent_tasks').select('id, creator_id, instruction, repeat, next_run_at')
    .eq('status', 'active').lte('next_run_at', nowIso).order('next_run_at', { ascending: true }).limit(5);
  if (due.error) { console.error('[cron/agent-tasks] list failed:', due.error.code); return json({ ok: false }, 500); }

  for (const row of (due.data ?? []) as Array<{ id: string; creator_id: string; instruction: string; repeat: string; next_run_at: string }>) {
    const repeat = isRepeat(row.repeat) ? row.repeat : 'once';
    const nextMs = nextRunAfter(repeat, nowMs);
    // Claim: only succeeds while next_run_at is still the value we read.
    const claim = await admin.from('agent_tasks')
      .update({ last_run_at: nowIso, next_run_at: nextMs === null ? null : new Date(nextMs).toISOString(), status: nextMs === null ? 'finished' : 'active' })
      .eq('id', row.id).eq('status', 'active').eq('next_run_at', row.next_run_at).select('id');
    if (claim.error || !claim.data?.length) continue;

    const finish = async (status: 'done' | 'stopped' | 'failed', report: string, made: number) => {
      await admin.from('agent_tasks').update({ last_status: status, last_report: report.slice(0, 2400), last_made: made }).eq('id', row.id);
    };
    const runId = randomUUID();
    try {
      const prof = await admin.from('creator_profile').select('*').eq('id', row.creator_id).maybeSingle();
      const profile = prof.data as CreatorProfile | null;
      if (!profile) { await finish('failed', 'The profile could not be loaded.', 0); return json({ ok: true, ran: 1, status: 'failed' }); }

      const gate = await checkAllowance(admin, profile.id, 'agent_run');
      if (!gate.allowed) { await finish('stopped', `Not run: ${gate.message}`, 0); return json({ ok: true, ran: 1, status: 'stopped' }); }
      const bumped = await admin.rpc('bump_api_usage', { p_creator: profile.id, p_provider: 'agent', p_bucket: 'run', p_day: nowIso.slice(0, 10), p_units: 1 });
      if (bumped.error) console.error('[cron/agent-tasks] usage counter failed:', bumped.error.code);

      const ctx = { supabase: admin, user: { id: profile.user_id }, profile } as unknown as CreatorContext;
      const result = await runAsCreator(ctx, async () => {
        const now = () => new Date();
        const data = await loadAgentData(ctx.supabase, profile);
        const tools = buildRuntimeTools({ ctx, data, now, search: makeWebSearch() }).filter((t) => TASK_TOOLS.includes(t.spec.name));
        return runAgent({
          llm: makeToolLlm(),
          system: agentSystem(profile, now().toISOString().slice(0, 10)),
          tools, history: [], message: taskMessage(row.instruction), runId,
          store: createActionStore(ctx.supabase, profile.id),
          now: () => Date.now(),
          dataNumbers: dataNumbersFor(data, now()),
        });
      });
      if (!result.ok) { await finish('failed', 'The AI service could not finish this task.' + (nextMs === null ? ' Add it again to retry.' : ' It will try again on schedule.'), result.actions.length); return json({ ok: true, ran: 1, status: 'failed' }); }
      await finish(result.stopped === 'done' ? 'done' : 'stopped', result.reply, result.actions.length);
      return json({ ok: true, ran: 1, status: 'done' });
    } catch (err) {
      console.error('[cron/agent-tasks]', err instanceof Error ? err.message : 'unknown');
      await finish('failed', 'The task hit an error.', 0);
      return json({ ok: true, ran: 1, status: 'failed' });
    }
  }
  return json({ ok: true, ran: 0 });
}
export const GET = handle;
export const POST = handle;
