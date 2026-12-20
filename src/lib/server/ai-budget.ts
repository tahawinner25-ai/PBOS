import 'server-only';
import { BUDGET_DETAIL, budgetKey, dailyAiCap } from '@/lib/ai-budget';
import type { LlmCall } from '@/lib/agent/llm';
import type { ToolLlm } from '@/lib/agent/tool-llm';
import { createAdminClient } from '@/lib/supabase/admin';
import { sharedRateLimit } from '@/lib/server/rate-limit';

/** Counts one AI call against today's platform-wide cap. True = go ahead. Fails open if the counter is unreachable. */
export async function spendAiCall(now: Date = new Date()): Promise<boolean> {
  const cap = dailyAiCap();
  if (cap === 0) return true;
  const r = await sharedRateLimit(budgetKey(now), cap, 48 * 3_600_000);
  if (!r.allowed) console.error('[ai-budget] daily AI call cap reached:', cap);
  return r.allowed;
}

export const withBudget = (call: LlmCall): LlmCall => async (args) => ((await spendAiCall()) ? call(args) : { ok: false, reason: 'http_error', detail: BUDGET_DETAIL });
export const withToolBudget = (call: ToolLlm): ToolLlm => async (args) => ((await spendAiCall()) ? call(args) : { ok: false, reason: 'http_error', detail: BUDGET_DETAIL });

/** Today's usage for the founder check. */
export async function aiBudgetToday(now: Date = new Date()): Promise<{ used: number; cap: number } | null> {
  const db = createAdminClient();
  if (!db) return null;
  const { data } = await db.from('rate_limits').select('count').eq('key', budgetKey(now)).maybeSingle();
  return { used: Number((data as { count?: unknown } | null)?.count ?? 0) || 0, cap: dailyAiCap() };
}
