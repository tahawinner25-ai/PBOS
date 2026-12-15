import 'server-only';
import { revalidatePath } from 'next/cache';
import { toolByName } from '@/lib/agent/tools/specs';
import { collectNumbers } from '@/lib/agent/validate';
import { changeCheckFor, confirmChange } from '@/lib/agent/verify';
import type { CreatorContext } from '@/lib/auth';
import { applyChange } from '@/lib/server/agent-exec';
import { loadAction } from '@/lib/server/agent-log';
import { rateLimit } from '@/lib/server/rate-limit';

export type ApproveOutcome = { ok: true; message: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const cut = (s: string) => s.slice(0, 300);
const touch = () => revalidatePath('/agent');
const fail = (error: string): ApproveOutcome => ({ ok: false, error });

/**
 * Runs one stored, pending 'change' card for this creator: claim once, re-validate the stored arguments, apply, read back.
 * The only inputs are the creator and the row id; the arguments always come from the stored row. Shared by the Approve button
 * and by the connected-app confirmation (only when the creator has switched that on).
 */
export async function approveStoredAction(ctx: CreatorContext, id: string): Promise<ApproveOutcome> {
  const { supabase, profile } = ctx;
  if (typeof id !== 'string' || !UUID.test(id)) return fail('That request was not found.');
  if (!rateLimit(`agent-decide:${profile.id}`, 40, 60_000).allowed) return fail('Too many decisions in a minute. Wait a moment.');

  const { row, failed } = await loadAction(supabase, profile.id, id);
  if (failed) return fail('Could not read that request. Try again in a moment.');
  if (!row) return fail('That request was not found.');
  if (row.tier !== 'change') return fail('Only requests waiting for approval can be approved.');
  if (row.status !== 'pending') return fail(row.status === 'approved' ? 'This was already approved.' : row.status === 'dismissed' ? 'You already dismissed this request.' : 'This request can no longer be approved.');

  const spec = toolByName(row.tool);
  if (!spec || spec.tier !== 'change') return fail('This kind of request is not supported.');
  const own = collectNumbers(row.args);
  const parsed = spec.parse(row.args, { now: new Date(), userNumbers: own, allowedNumbers: own, stored: true });
  if (!parsed.ok) {
    await supabase.from('agent_actions').update({ status: 'failed', result: { error: cut(parsed.error) } }).eq('id', row.id).eq('creator_id', profile.id).eq('status', 'pending');
    touch();
    return fail('This request was not valid any more, so it was not applied. Ask the agent again.');
  }

  const claimed = await supabase.from('agent_actions').update({ status: 'approved', decided_at: new Date().toISOString() }).eq('id', row.id).eq('creator_id', profile.id).eq('status', 'pending').select('id');
  if (claimed.error) { console.error('[agent-approve] claim failed:', claimed.error.code); return fail('Could not save your decision. Nothing was changed. Try again in a moment.'); }
  if (!claimed.data?.length) return fail('This request was already decided.');

  const outcome = await applyChange(ctx, row.tool, parsed.value);
  if (!outcome.ok) {
    await supabase.from('agent_actions').update({ status: 'failed', result: { error: cut(outcome.error) } }).eq('id', row.id).eq('creator_id', profile.id).eq('status', 'approved');
    touch();
    return fail(outcome.error);
  }
  const confirmed = await confirmChange(supabase as never, profile.id, row.tool, parsed.value as Record<string, unknown>);
  if (!confirmed.ok) {
    const error = `It was applied, but the result could not be confirmed (${confirmed.reason}). Check the page before relying on it.`;
    await supabase.from('agent_actions').update({ status: 'failed', result: { error: cut(error) } }).eq('id', row.id).eq('creator_id', profile.id).eq('status', 'approved');
    touch();
    return fail(error);
  }
  await supabase.from('agent_actions').update({ result: { message: cut(outcome.message), ...(changeCheckFor(row.tool, parsed.value as Record<string, unknown>) ? { verified: true } : {}) } }).eq('id', row.id).eq('creator_id', profile.id);
  touch();
  return { ok: true, message: outcome.message };
}
