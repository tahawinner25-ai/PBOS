/** Reads the answer of the database's rate_limit_hit function. Pure, so the fallback rules are tested. */
export type Limit = { allowed: boolean; retryAfterSec: number };

/** The shared answer if it is well formed, otherwise the in-memory answer (a limiter outage must not take the app down). */
export function interpretShared(local: Limit, data: unknown, error: unknown): Limit {
  const row = Array.isArray(data) ? (data[0] as { allowed?: unknown; retry_after?: unknown } | undefined) : undefined;
  if (error || !row || typeof row.allowed !== 'boolean') return local;
  const retry = Number(row.retry_after);
  return { allowed: row.allowed, retryAfterSec: Number.isFinite(retry) && retry > 0 ? retry : 0 };
}
