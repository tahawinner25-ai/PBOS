/** Platform-wide daily cap on AI calls, so a bug, a loop or abuse cannot run up the AI bill unnoticed. Pure parts, tested. */
export const DEFAULT_DAILY_AI_CALLS = 4000;

/** AI_DAILY_CALL_CAP: a whole number. 0 turns the cap off. Anything else invalid uses the default. */
export function dailyAiCap(env: Record<string, string | undefined> = process.env): number {
  const raw = env.AI_DAILY_CALL_CAP?.trim();
  if (!raw) return DEFAULT_DAILY_AI_CALLS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : DEFAULT_DAILY_AI_CALLS;
}

export const budgetKey = (now: Date = new Date()): string => `ai-day:${now.toISOString().slice(0, 10)}`;
export const BUDGET_DETAIL = 'daily_ai_budget';
