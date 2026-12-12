'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { dbFail, fail, ok, withCreator } from '@/lib/action-helpers';
import { cleanHour, cleanInstruction, nextAtHour, isRepeat, MAX_ACTIVE_TASKS, TASK_MIN } from '@/lib/agent/tasks';
import { BACKGROUND_PAID_NOTE, canRunInBackground } from '@/lib/plans';
import { planOf } from '@/lib/server/allowance';
import { runDueTasks } from '@/lib/server/agent-task-runner';
import { rules } from '@/lib/validation';
import type { ActionResult } from '@/lib/types';

/** Hands the agent a task. It starts right away in the background and leaves a report; changes wait for approval. */
export async function addAgentTask(input: { instruction: string; repeat: string; hour?: number | null }): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const instruction = cleanInstruction(input.instruction);
    if (instruction.length < TASK_MIN) return fail('Describe the task in a sentence.');
    if (!isRepeat(input.repeat)) return fail('Choose once, daily or weekly.');
    const hour = cleanHour(input.hour ?? null);
    if (input.hour != null && hour === null) return fail('Choose a time of day.');
    if ((input.repeat !== 'once' || hour !== null) && !canRunInBackground(await planOf(supabase, profile.id))) return fail(BACKGROUND_PAID_NOTE);
    const { count, error: cErr } = await supabase.from('agent_tasks').select('id', { count: 'exact', head: true }).eq('creator_id', profile.id).eq('status', 'active');
    if (cErr) return dbFail('addAgentTask count', cErr);
    if ((count ?? 0) >= MAX_ACTIVE_TASKS) return fail(`You can have ${MAX_ACTIVE_TASKS} active tasks. Pause or delete one first.`);
    const { error } = await supabase.from('agent_tasks').insert({ creator_id: profile.id, instruction, repeat: input.repeat, status: 'active', run_hour: hour, next_run_at: new Date(hour === null ? Date.now() : nextAtHour(hour, Date.now())).toISOString() });
    if (error) return dbFail('addAgentTask insert', error);
    // Start it now, after this response is sent, so it does not wait for a scheduler. The schedulers remain the backstop.
    if (hour === null) after(async () => { try { await runDueTasks({ creatorId: profile.id, many: false }); } catch { /* the scheduler will pick it up */ } });
    revalidatePath('/agent');
    if (hour !== null) return ok('Task added. It will run at the time you chose and leave a report here.');
    return ok('Task added. The agent is starting it now and will leave a report here (refresh in a minute).');
  });
}

export async function setAgentTaskActive(id: string, active: boolean): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const idRes = rules.uuid()(id, 'Task');
    if (!idRes.ok) return fail(idRes.error);
    let startNow = true;
    let patch: { status: string; next_run_at: string | null } = { status: 'paused', next_run_at: null };
    if (active) {
      const row = await supabase.from('agent_tasks').select('run_hour').eq('id', idRes.value).eq('creator_id', profile.id).maybeSingle();
      const hour = cleanHour((row.data as { run_hour: number | null } | null)?.run_hour ?? null);
      startNow = hour === null;
      patch = { status: 'active', next_run_at: new Date(hour === null ? Date.now() : nextAtHour(hour, Date.now())).toISOString() };
    }
    const { error } = await supabase.from('agent_tasks').update(patch).eq('id', idRes.value).eq('creator_id', profile.id);
    if (error) return dbFail('setAgentTaskActive', error);
    if (active && startNow) after(async () => { try { await runDueTasks({ creatorId: profile.id, many: false }); } catch { /* the scheduler will pick it up */ } });
    revalidatePath('/agent');
    return ok(active ? (startNow ? 'Task is starting again now.' : 'Task resumed. It will run at its set time.') : 'Task paused.');
  });
}

export async function deleteAgentTask(id: string): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const idRes = rules.uuid()(id, 'Task');
    if (!idRes.ok) return fail(idRes.error);
    const { error } = await supabase.from('agent_tasks').delete().eq('id', idRes.value).eq('creator_id', profile.id);
    if (error) return dbFail('deleteAgentTask', error);
    revalidatePath('/agent');
    return ok('Task deleted.');
  });
}
