'use server';

import { revalidatePath } from 'next/cache';
import { dbFail, fail, ok, withCreator } from '@/lib/action-helpers';
import { cleanGoal, isLevel } from '@/lib/agent/autopilot';
import { BACKGROUND_PAID_NOTE, canRunInBackground } from '@/lib/plans';
import { planOf } from '@/lib/server/allowance';
import type { ActionResult } from '@/lib/types';

/** Saves the creator's goal and how much the agent may do in the background. Only 'off' and 'prepare' exist; nothing here can post. */
export async function saveAutopilot(input: { goal: string; level: string; paused: boolean }): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const goal = cleanGoal(input.goal);
    if (!isLevel(input.level)) return fail('Choose Off or Prepare.');
    if (input.level === 'prepare' && goal.length < 10) return fail('Write your goal first (at least a sentence) so the agent knows what to work toward.');
    if (input.level === 'prepare' && !input.paused && !canRunInBackground(await planOf(supabase, profile.id))) return fail(BACKGROUND_PAID_NOTE);
    const { error } = await supabase.from('agent_autopilot').upsert(
      { creator_id: profile.id, goal, level: input.level, paused: input.paused === true, updated_at: new Date().toISOString() },
      { onConflict: 'creator_id' },
    );
    if (error) return dbFail('saveAutopilot', error);
    revalidatePath('/agent');
    return ok(input.level === 'prepare' && !input.paused ? 'Saved. The agent will prepare work for you about once a day.' : 'Saved.');
  });
}
