import type { LlmCall, LlmResult } from '@/lib/agent/llm';

/** Failures that mean "this provider cannot serve us" (bad or missing key, no balance, unknown model, unreachable), not "the model answered badly". */
export function providerUnusable(r: LlmResult): boolean {
  if (r.ok) return false;
  if (r.reason === 'not_configured' || r.reason === 'network') return true;
  if (r.reason !== 'http_error') return false;
  const status = Number(/^(\d{3})\b/.exec(r.detail ?? '')?.[1] ?? 0);
  return status === 401 || status === 402 || status === 403 || status === 404;
}

/** Tries the primary caller, and only when that provider is unusable (not for a bad answer) tries the fallback once. */
export function withFallback(primary: LlmCall, fallback: LlmCall | null): LlmCall {
  return async (args) => {
    const first = await primary(args);
    if (!fallback || !providerUnusable(first)) return first;
    return fallback(args);
  };
}
