import 'server-only';
import { randomUUID } from 'node:crypto';
import { agentSystem } from '@/lib/agent/agent-prompt';
import { loadMemories } from '@/lib/server/agent-memory';
import { loadPreferences } from '@/lib/server/agent-preferences';
import { runAgent } from '@/lib/agent/runner';
import { BACKGROUND_PAID_NOTE, canRunInBackground } from '@/lib/plans';
import { planOf } from '@/lib/server/allowance';
import { cleanHour, isRepeat, nextRunAfter, taskMessage, TASK_TOOLS } from '@/lib/agent/tasks';
import { runAsCreator } from '@/lib/headless-context';
import { aiReady, makeToolLlm, makeWebSearch } from '@/lib/server/ai';
import { checkAllowance } from '@/lib/server/allowance';
import { createActionStore } from '@/lib/server/agent-log';
import { buildRuntimeTools, dataNumbersFor } from '@/lib/server/agent-tools';
import { underGlobalLimit } from '@/lib/server/budget';
import { loadAgentData } from '@/lib/server/data';
import { createAdminClient } from '@/lib/supabase/admin';
import type { CreatorContext } from '@/lib/auth';
import type { CreatorProfile } from '@/lib/types';

type Row = { id: string; creator_id: string; instruction: string; repeat: string; next_run_at: string; run_hour: number | null };

/** After this much time in one call, no NEW task is started (a run can take up to 4 minutes; the function limit is 5). */
const START_NEW_RUN_BEFORE_MS = 40_000;

/**
 * Runs due agent tasks. `creatorId` limits it to one creator (used right after they add a task); `many` lets one call
 * work through several due tasks (used by the schedulers). Each task is claimed first (and a repeating one is
 * rescheduled in the same step), so overlapping calls never run it twice. Same safety as every background run: tools come
 * from TASK_TOOLS, 'change' tools only queue approval cards, every run counts against the plan allowance, and the task
 * text and report are never logged.
 */
export async function runDueTasks(opts: { creatorId?: string; many: boolean }): Promise<{ ran: number; reason?: string }> {
  const admin = createAdminClient();
  if (!admin) return { ran: 0, reason: 'service key missing' };
  if (!aiReady()) return { ran: 0, reason: 'ai not configured' };
  if (!(await underGlobalLimit(admin))) return { ran: 0, reason: 'global limit' };

  const started = Date.now();
  let ran = 0;
  for (;;) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let q = admin.from('agent_tasks').select('id, creator_id, instruction, repeat, next_run_at, run_hour').eq('status', 'active').lte('next_run_at', nowIso);
    if (opts.creatorId) q = q.eq('creator_id', opts.creatorId);
    const due = await q.order('next_run_at', { ascending: true }).limit(3);
    if (due.error) { console.error('[agent-tasks] list failed:', due.error.code); return { ran, reason: 'list failed' }; }

    let didOne = false;
    for (const row of (due.data ?? []) as Row[]) {
      const repeat = isRepeat(row.repeat) ? row.repeat : 'once';
      if (opts.many && (repeat !== 'once' || row.run_hour !== null) && !canRunInBackground(await planOf(admin, row.creator_id))) {
        await admin.from('agent_tasks').update({ status: 'paused', next_run_at: null, last_status: 'stopped', last_report: `Paused: ${BACKGROUND_PAID_NOTE}` }).eq('id', row.id).eq('status', 'active');
        continue;
      }
      const nextMs = nextRunAfter(repeat, nowMs, cleanHour(row.run_hour));
      const claim = await admin.from('agent_tasks')
        .update({ last_run_at: nowIso, next_run_at: nextMs === null ? null : new Date(nextMs).toISOString(), status: nextMs === null ? 'finished' : 'active' })
        .eq('id', row.id).eq('status', 'active').eq('next_run_at', row.next_run_at).select('id');
      if (claim.error || !claim.data?.length) continue;
      await runOne(admin, row, nowIso, nextMs === null);
      ran += 1;
      didOne = true;
      break;
    }
    if (!didOne || !opts.many || Date.now() - started > START_NEW_RUN_BEFORE_MS) return { ran };
  }
}

async function runOne(admin: NonNullable<ReturnType<typeof createAdminClient>>, row: Row, nowIso: string, oneOff: boolean): Promise<void> {
  const finish = async (status: 'done' | 'stopped' | 'failed', report: string, made: number) => {
    await admin.from('agent_tasks').update({ last_status: status, last_report: report.slice(0, 2400), last_made: made }).eq('id', row.id);
  };
  const runId = randomUUID();
  try {
    const prof = await admin.from('creator_profile').select('*').eq('id', row.creator_id).maybeSingle();
    const profile = prof.data as CreatorProfile | null;
    if (!profile) return finish('failed', 'The profile could not be loaded.', 0);

    const gate = await checkAllowance(admin, profile.id, 'agent_run');
    if (!gate.allowed) return finish('stopped', `Not run: ${gate.message}`, 0);
    const bumped = await admin.rpc('bump_api_usage', { p_creator: profile.id, p_provider: 'agent', p_bucket: 'run', p_day: nowIso.slice(0, 10), p_units: 1 });
    if (bumped.error) console.error('[agent-tasks] usage counter failed:', bumped.error.code);

    const ctx = { supabase: admin, user: { id: profile.user_id }, profile } as unknown as CreatorContext;
    const result = await runAsCreator(ctx, async () => {
      const now = () => new Date();
      const data = await loadAgentData(ctx.supabase, profile);
      const tools = buildRuntimeTools({ ctx, data, now, search: makeWebSearch() }).filter((t) => TASK_TOOLS.includes(t.spec.name));
      return runAgent({
        llm: makeToolLlm(),
        system: agentSystem(profile, now().toISOString().slice(0, 10), (await loadMemories(ctx.supabase, profile.id)).map((m) => m.note), await loadPreferences(ctx.supabase, profile.id)),
        tools, history: [], message: taskMessage(row.instruction), runId,
        store: createActionStore(ctx.supabase, profile.id),
        now: () => Date.now(),
        dataNumbers: dataNumbersFor(data, now()),
      });
    });
    if (!result.ok) return finish('failed', 'The AI service could not finish this task.' + (oneOff ? ' Add it again to retry.' : ' It will try again on schedule.'), result.actions.length);
    return finish(result.stopped === 'done' ? 'done' : 'stopped', result.reply, result.actions.length);
  } catch (err) {
    console.error('[agent-tasks]', err instanceof Error ? err.message : 'unknown');
    return finish('failed', 'The task hit an error.', 0);
  }
}
