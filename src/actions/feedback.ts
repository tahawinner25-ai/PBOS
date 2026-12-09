'use server';

import { dbFail, fail, ok, withCreator } from '@/lib/action-helpers';
import { cleanFeedback, cleanPage, FEEDBACK_MIN, FEEDBACK_PER_DAY, isFeedbackKind } from '@/lib/feedback';
import type { ActionResult } from '@/lib/types';

/** Sends one piece of feedback to the founder. At most 5 a day per creator. */
export async function sendFeedback(input: { kind: string; message: string; page?: string }): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const message = cleanFeedback(input.message);
    if (!isFeedbackKind(input.kind)) return fail('Choose what kind of feedback this is.');
    if (message.length < FEEDBACK_MIN) return fail('Write a few words so we can understand it.');
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const recent = await supabase.from('feedback').select('id', { count: 'exact', head: true }).eq('creator_id', profile.id).gte('created_at', since);
    if (recent.error) return dbFail('sendFeedback', recent.error);
    if ((recent.count ?? 0) >= FEEDBACK_PER_DAY) return fail('You have sent a lot of feedback today. Thank you; please try again tomorrow.');
    const { error } = await supabase.from('feedback').insert({ creator_id: profile.id, kind: input.kind, message, page: cleanPage(input.page) });
    if (error) return dbFail('sendFeedback', error);
    return ok('Thank you. This goes straight to the person building PBOS.');
  });
}
