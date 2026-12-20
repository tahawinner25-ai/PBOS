import 'server-only';
import { interpretShared } from '@/lib/shared-limit';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Best-effort in-memory rate limiter. On serverless platforms each instance keeps its own
 * counters, so this slows casual abuse (and runaway LLM spend) but is not a hard guarantee.
 * Put a shared limiter (Upstash, Vercel WAF) in front for strict limits.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      buckets.forEach((v, k) => {
        if (v.resetAt <= now) buckets.delete(k);
      });
    }
    return { allowed: true, retryAfterSec: 0 };
  }
  bucket.count += 1;
  return { allowed: bucket.count <= limit, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) };
}

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

/**
 * A limit shared by every server instance (one counter per key in the database). It still runs the in-memory check first, so a
 * burst on one instance is stopped without a database call. If the database cannot be reached it falls back to the in-memory
 * answer: a limiter outage must not take the app down. Use it where a per-instance limit is too weak: public endpoints,
 * hourly AI caps and billing.
 */
export async function sharedRateLimit(key: string, limit: number, windowMs: number, client?: RpcClient | null): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const local = rateLimit(key, limit, windowMs);
  if (!local.allowed) return local;
  try {
    const db = client === undefined ? createAdminClient() : client;
    if (!db) return local;
    const { data, error } = await db.rpc('rate_limit_hit', { p_key: key.slice(0, 200), p_limit: limit, p_window_seconds: Math.max(1, Math.ceil(windowMs / 1000)) });
    return interpretShared(local, data, error);
  } catch {
    return local;
  }
}
