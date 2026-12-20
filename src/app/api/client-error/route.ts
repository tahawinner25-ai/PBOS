import { json, clientIp, readJsonObject, sameOrigin } from '@/lib/server/http';
import { reportError } from '@/lib/server/error-report';
import { sharedRateLimit } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Browsers report a crashed page here so it reaches error tracking. Public (a signed-out visitor can crash too), so it
 * is same-origin only, tiny, rate limited per connection and overall, and forwards nothing but the error text and path.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ ok: false }, 403);
  const burst = await sharedRateLimit(`client-error:${clientIp(request)}`, 10, 60_000);
  if (!burst.allowed) return json({ ok: false }, 429, { 'Retry-After': String(burst.retryAfterSec) });
  if (!(await sharedRateLimit('client-error:all', 300, 3_600_000)).allowed) return json({ ok: false }, 429);
  if (!process.env.SENTRY_DSN) return new Response(null, { status: 204 });
  const body = await readJsonObject(request, 4_000);
  if (body === null) return json({ ok: false }, 400);
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  const error = Object.assign(new Error(str(body.message, 300) || 'Client error'), { name: str(body.name, 60) || 'Error', stack: str(body.stack, 2_500) });
  await reportError(error, { source: 'client', route: str(body.path, 120) });
  return new Response(null, { status: 204 });
}
