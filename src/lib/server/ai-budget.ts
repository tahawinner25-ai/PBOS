import 'server-only';
import { BUDGET_DETAIL, USER_BUDGET_DETAIL, budgetKey, dailyAiCap, dailyUserAiCap, userBudgetKey } from '@/lib/ai-budget';
import type { LlmCall } from '@/lib/agent/llm';
import type { ToolLlm } from '@/lib/agent/tool-llm';
import { createAdminClient } from '@/lib/supabase/admin';
import { sharedRateLimit } from '@/lib/server/rate-limit';

/** The signed-in person, when there is one. Scheduled jobs have no session, so only the platform cap applies to them. */
async function signedInUser(): Promise<string | null> {
  try {
    const { auth } = await import('@clerk/nextjs/server');
    return (await auth()).userId;
  } catch {
    return null;
  }
}

/**
 * Counts one AI request against the person's daily budget, then the platform's. Returns why it was refused, or null to go
 * ahead. The person is checked first, so someone who is over their budget does not use up everyone else's. Like every
 * shared limit here it falls back to a per-instance count if the database cannot be reached.
 */
export async function aiBudgetBlock(now: Date = new Date()): Promise<typeof BUDGET_DETAIL | typeof USER_BUDGET_DETAIL | null> {
  const userCap = dailyUserAiCap();
  const userId = userCap === 0 ? null : await signedInUser();
  if (userId && !(await sharedRateLimit(userBudgetKey(userId, now), userCap, 48 * 3_600_000)).allowed) return USER_BUDGET_DETAIL;
  const cap = dailyAiCap();
  if (cap === 0) return null;
  const r = await sharedRateLimit(budgetKey(now), cap, 48 * 3_600_000);
  if (!r.allowed) console.error('[ai-budget] daily AI call cap reached:', cap);
  return r.allowed ? null : BUDGET_DETAIL;
}

/** True = go ahead. */
export const spendAiCall = async (now: Date = new Date()): Promise<boolean> => (await aiBudgetBlock(now)) === null;

export const withBudget = (call: LlmCall): LlmCall => async (args) => {
  const blocked = await aiBudgetBlock();
  return blocked ? { ok: false, reason: 'http_error', detail: blocked } : call(args);
};
export const withToolBudget = (call: ToolLlm): ToolLlm => async (args) => {
  const blocked = await aiBudgetBlock();
  return blocked ? { ok: false, reason: 'http_error', detail: blocked } : call(args);
};

/** Today's usage for the founder check. */
export async function aiBudgetToday(now: Date = new Date()): Promise<{ used: number; cap: number } | null> {
  const db = createAdminClient();
  if (!db) return null;
  const { data } = await db.from('rate_limits').select('count').eq('key', budgetKey(now)).maybeSingle();
  return { used: Number((data as { count?: unknown } | null)?.count ?? 0) || 0, cap: dailyAiCap() };
}
