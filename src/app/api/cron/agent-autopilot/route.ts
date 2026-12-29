import { randomUUID } from 'node:crypto';
import { agentSystem } from '@/lib/agent/agent-prompt';
import { loadMemories } from '@/lib/server/agent-memory';
import { loadPreferences } from '@/lib/server/agent-preferences';
import { autopilotMessage, isDue, RUN_EVERY_HOURS } from '@/lib/agent/autopilot';
import { TASK_TOOLS } from '@/lib/agent/tasks';
import { runAgent } from '@/lib/agent/runner';
import { runAsCreator } from '@/lib/headless-context';
import { aiReady, makeToolLlm, makeWebSearch } from '@/lib/server/ai';
import { checkAllowance, planOf } from '@/lib/server/allowance';
import { BACKGROUND_PAID_NOTE, canRunInBackground } from '@/lib/plans';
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
 * Background agent runs ("prepare" mode). Each call handles ONE due creator, so a single run always fits the time limit;
 * the schedule calls it every few minutes. The run uses only the safe tools in HEADLESS_TOOLS, counts against the same
 * daily and plan allowances as a chat request, and leaves a report in the creator's Inbox. Nothing is posted or emailed.
 */
async function handle(request: Request) {
  if (!cronAuthorized(request)) return json({ error: 'unauthorized' }, 401);
  const admin = createAdminClient();
  if (!admin) return json({ ok: false, reason: 'service key missing' }, 503);
  if (!aiReady()) return json({ ok: false, reason: 'ai not configured' }, 503);
  if (!(await underGlobalLimit(admin))) return json({ ok: true, ran: 0, reason: 'global limit' });

  const nowMs = Date.now();
  const cutoff = new Date(nowMs - RUN_EVERY_HOURS * 3_600_000).toISOString();
  const due = await admin
    .from('agent_autopilot')
    .select('creator_id, goal, last_run_at')
    .eq('level', 'prepare').eq('paused', false)
    .or(`last_run_at.is.null,last_run_at.lt.${cutoff}`)
    .order('last_run_at', { ascending: true, nullsFirst: true })
    .limit(5);
  if (due.error) { console.error('[cron/agent-autopilot] list failed:', due.error.code); return json({ ok: false }, 500); }

  let ran = 0;
  for (const row of (due.data ?? []) as Array<{ creator_id: string; goal: string; last_run_at: string | null }>) {
    if (!isDue(row.last_run_at, nowMs)) continue;
    if (!canRunInBackground(await planOf(admin, row.creator_id))) {
      // Free plan (or a downgrade): switch Prepare off once, with a note, instead of skipping it every day.
      await admin.from('agent_autopilot').update({ paused: true }).eq('creator_id', row.creator_id);
      await admin.from('agent_autopilot_runs').insert({ creator_id: row.creator_id, run_id: randomUUID(), status: 'stopped', report: `Paused: ${BACKGROUND_PAID_NOTE}`, made: 0 });
      continue;
    }
    // Claim the slot first so an overlapping call cannot run the same creator twice.
    const claim = await admin.from('agent_autopilot').update({ last_run_at: new Date(nowMs).toISOString(), last_run_status: 'running' })
      .eq('creator_id', row.creator_id).eq('level', 'prepare').eq('paused', false)
      .or(`last_run_at.is.null,last_run_at.lt.${cutoff}`).select('creator_id');
    if (claim.error || !claim.data?.length) continue;

    const finish = async (status: 'done' | 'stopped' | 'failed', report: string, made: number, runId: string) => {
      await admin.from('agent_autopilot').update({ last_run_status: status }).eq('creator_id', row.creator_id);
      await admin.from('agent_autopilot_runs').insert({ creator_id: row.creator_id, run_id: runId, status, report: report.slice(0, 2400), made });
    };
    const runId = randomUUID();
    try {
      const prof = await admin.from('creator_profile').select('*').eq('id', row.creator_id).maybeSingle();
      const profile = prof.data as CreatorProfile | null;
      if (!profile) { await finish('failed', 'The profile could not be loaded.', 0, runId); { ran += 1; if (Date.now() - nowMs > 40_000) return json({ ok: true, ran }); continue; } }

      const gate = await checkAllowance(admin, profile.id, 'agent_run');
      if (!gate.allowed) { await finish('stopped', `Skipped today: ${gate.message}`, 0, runId); { ran += 1; if (Date.now() - nowMs > 40_000) return json({ ok: true, ran }); continue; } }
      const bumped = await admin.rpc('bump_api_usage', { p_creator: profile.id, p_provider: 'agent', p_bucket: 'run', p_day: new Date().toISOString().slice(0, 10), p_units: 1 });
      if (bumped.error) console.error('[cron/agent-autopilot] usage counter failed:', bumped.error.code);

      const ctx = { supabase: admin, user: { id: profile.user_id }, profile } as unknown as CreatorContext;
      const result = await runAsCreator(ctx, async () => {
        const now = () => new Date();
        const data = await loadAgentData(ctx.supabase, profile);
        const tools = buildRuntimeTools({ ctx, data, now, search: makeWebSearch() }).filter((t) => TASK_TOOLS.includes(t.spec.name));
        return runAgent({
          llm: makeToolLlm(),
          system: agentSystem(profile, now().toISOString().slice(0, 10), (await loadMemories(ctx.supabase, profile.id)).map((m) => m.note), await loadPreferences(ctx.supabase, profile.id)),
          tools,
          history: [],
          message: autopilotMessage(row.goal),
          runId,
          store: createActionStore(ctx.supabase, profile.id),
          now: () => Date.now(),
          dataNumbers: dataNumbersFor(data, now()),
        });
      });
      if (!result.ok) { await finish('failed', 'The AI service could not finish this run. It will try again tomorrow.', result.actions.length, runId); { ran += 1; if (Date.now() - nowMs > 40_000) return json({ ok: true, ran }); continue; } }
      await finish(result.stopped === 'done' ? 'done' : 'stopped', result.reply, result.actions.length, runId);
      { ran += 1; if (Date.now() - nowMs > 40_000) return json({ ok: true, ran }); continue; }
    } catch (err) {
      console.error('[cron/agent-autopilot]', err instanceof Error ? err.message : 'unknown');
      await finish('failed', 'The run hit an error. It will try again tomorrow.', 0, runId);
      { ran += 1; if (Date.now() - nowMs > 40_000) return json({ ok: true, ran }); continue; }
    }
  }
  return json({ ok: true, ran });
}
export const GET = handle;
export const POST = handle;
