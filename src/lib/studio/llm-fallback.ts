import type { LlmCall, LlmResult } from '@/lib/agent/llm';

/** Failures that mean "this provider cannot serve us" (bad or missing key, no balance, unknown model, unreachable), not "the model answered badly". */
export function providerUnusable(r: LlmResult): boolean {
  if (r.ok) return false;
  if (r.reason === 'not_configured' || r.reason === 'network') return true;
  if (r.reason !== 'http_error') return false;
  const status = Number(/^(\d{3})\b/.exec(r.detail ?? '')?.[1] ?? 0);
  return status === 401 || status === 402 || status === 403 || status === 404;
}

/** Remembers (per server process) that the primary provider just failed, so the next requests skip it instead of paying for a doomed call first. */
export interface FallbackMemory { skipPrimaryUntil: number }
export const SKIP_PRIMARY_MS = 5 * 60_000;

/**
 * Tries the primary caller, and only when that provider is unusable (not for a bad answer) tries the fallback once.
 * With a `memory`, a primary that was unusable is skipped for 5 minutes and then tried again.
 */
export function withFallback(primary: LlmCall, fallback: LlmCall | null, memory?: FallbackMemory, now: () => number = Date.now): LlmCall {
  return async (args) => {
    if (fallback && memory && now() < memory.skipPrimaryUntil) return fallback(args);
    const first = await primary(args);
    if (!fallback || !providerUnusable(first)) return first;
    if (memory) memory.skipPrimaryUntil = now() + SKIP_PRIMARY_MS;
    return fallback(args);
  };
}
