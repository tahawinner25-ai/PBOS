'use server';

import { revalidatePath } from 'next/cache';
import { dbFail, fail, ok, withCreator } from '@/lib/action-helpers';
import { approveStoredAction } from '@/lib/server/agent-approve';
import { undoCreated } from '@/lib/server/agent-exec';
import { loadAction } from '@/lib/server/agent-log';
import { rateLimit } from '@/lib/server/rate-limit';
import type { ActionResult } from '@/lib/types';

/**
 * The creator's three buttons on the agent's activity feed. This is the only code that runs an agent-proposed
 * change, and it runs it from the stored row (never from anything the browser sends except the row id):
 *
 *   Approve  claims the row (pending -> approved, once), re-validates the stored arguments, applies the change,
 *            and records the outcome. A second click finds the row already decided and does nothing.
 *   Dismiss  marks it dismissed; nothing changes.
 *   Undo     removes a record the agent created, unless the creator has built on it since.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const touch = () => revalidatePath('/agent');

export async function approveAgentAction(id: string): Promise<ActionResult> {
  return withCreator(async (ctx) => {
    const r = await approveStoredAction(ctx, id);
    return r.ok ? ok(r.message) : fail(r.error);
  });
}

export async function dismissAgentAction(id: string): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    if (typeof id !== 'string' || !UUID.test(id)) return fail('That request was not found.');
    const { data, error } = await supabase.from('agent_actions').update({ status: 'dismissed', decided_at: new Date().toISOString() }).eq('id', id).eq('creator_id', profile.id).eq('tier', 'change').eq('status', 'pending').select('id');
    if (error) return dbFail('dismissAgentAction', error);
    if (!data?.length) return fail('This request was already decided, or no longer exists.');
    touch();
    return ok('Dismissed. Nothing was changed.');
  });
}

export async function undoAgentAction(id: string): Promise<ActionResult> {
  return withCreator(async (ctx) => {
    const { supabase, profile } = ctx;
    if (typeof id !== 'string' || !UUID.test(id)) return fail('That item was not found.');
    if (!rateLimit(`agent-decide:${profile.id}`, 40, 60_000).allowed) return fail('Too many decisions in a minute. Wait a moment.');

    const { row, failed } = await loadAction(supabase, profile.id, id);
    if (failed) return fail('Could not read that item. Try again in a moment.');
    if (!row) return fail('That item was not found.');
    if (row.tier !== 'create' || row.status !== 'done') return fail(row.status === 'undone' ? 'This was already undone.' : 'Only items the agent created can be undone.');

    const outcome = await undoCreated(ctx, row);
    if (!outcome.ok) return fail(outcome.error);
    // Idempotent on purpose: if the record was already gone, the row still ends up marked undone.
    const up = await supabase.from('agent_actions').update({ status: 'undone', decided_at: new Date().toISOString() }).eq('id', row.id).eq('creator_id', profile.id).eq('status', 'done');
    if (up.error) return dbFail('undoAgentAction.settle', up.error);
    touch();
    return ok(outcome.message);
  });
}
