'use server';

import { revalidatePath } from 'next/cache';
import { dbFail, fail, ok, withCreator } from '@/lib/action-helpers';
import { cleanGoal, isLevel } from '@/lib/agent/autopilot';
import { BACKGROUND_PAID_NOTE } from '@/lib/plans';
import { backgroundAllowed } from '@/lib/server/allowance';
import type { ActionResult } from '@/lib/types';

/** Saves the creator's goal and how much the agent may do in the background. Only 'off' and 'prepare' exist; nothing here can post. */
export async function saveAutopilot(input: { goal: string; level: string; paused: boolean }): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const goal = cleanGoal(input.goal);
    if (!isLevel(input.level)) return fail('Choose Off or Prepare.');
    if (input.level === 'prepare' && goal.length < 10) return fail('Write your goal first (at least a sentence) so the agent knows what to work toward.');
    if (input.level === 'prepare' && !input.paused && !(await backgroundAllowed(profile.id))) return fail(BACKGROUND_PAID_NOTE);
    // Not an upsert: that would write creator_id and updated_at on insert/update paths the table's column grants do not allow
    // for a signed-in user, and the database refuses it. Update the allowed columns, or insert the allowed columns.
    const found = await supabase.from('agent_autopilot').select('creator_id').eq('creator_id', profile.id).maybeSingle();
    if (found.error) return dbFail('saveAutopilot find', found.error);
    const { error } = found.data
      ? await supabase.from('agent_autopilot').update({ goal, level: input.level, paused: input.paused === true, updated_at: new Date().toISOString() }).eq('creator_id', profile.id)
      : await supabase.from('agent_autopilot').insert({ creator_id: profile.id, goal, level: input.level, paused: input.paused === true });
    if (error) return dbFail('saveAutopilot', error);
    revalidatePath('/agent');
    return ok(input.level === 'prepare' && !input.paused ? 'Saved. The agent will prepare work for you about once a day.' : 'Saved.');
  });
}
