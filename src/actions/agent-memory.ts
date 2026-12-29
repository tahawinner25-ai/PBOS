'use server';

import { revalidatePath } from 'next/cache';
import { dbFail, fail, ok, withCreator } from '@/lib/action-helpers';
import { rules } from '@/lib/validation';
import type { ActionResult } from '@/lib/types';

export async function forgetMemory(id: string): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const idRes = rules.uuid()(id, 'Note');
    if (!idRes.ok) return fail(idRes.error);
    const { error } = await supabase.from('agent_memories').delete().eq('id', idRes.value).eq('creator_id', profile.id);
    if (error) return dbFail('forgetMemory', error);
    revalidatePath('/settings');
    revalidatePath('/agent/settings');
    return ok('Forgotten.');
  });
}
