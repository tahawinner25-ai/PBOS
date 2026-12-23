import { json, clientIp, readJsonObject, sameOrigin } from '@/lib/server/http';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { waitlistEmail } from '@/lib/waitlist';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UNAVAILABLE = 'The waitlist is not available right now. Please try again later.';

/**
 * Public "Join the waitlist". Stores the address and nothing else; it does not send email.
 * A new address and one already on the list get the same answer, so the form cannot be used to check who joined.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Cross-origin requests are not allowed.' }, 403);
  const body = await readJsonObject(request, 2_000);
  if (body === null) return json({ ok: false, error: 'The request could not be read. Reload the page and try again.' }, 400);
  // Honeypot: real visitors never fill the hidden "website" field.
  if (typeof body.website === 'string' && body.website.trim() !== '') return json({ ok: true });

  const perIp = await sharedRateLimit(`waitlist:${clientIp(request)}`, 5, 3_600_000);
  const all = perIp.allowed ? await sharedRateLimit('waitlist:all', 500, 3_600_000) : perIp;
  if (!perIp.allowed || !all.allowed) return json({ ok: false, error: 'Too many tries. Please try again later.' }, 429, { 'Retry-After': String(all.retryAfterSec) });

  const email = waitlistEmail(body.email);
  if (!email) return json({ ok: false, error: 'Enter an email address like name@example.com.' }, 400);

  const admin = createAdminClient();
  if (!admin) return json({ ok: false, error: UNAVAILABLE }, 503);
  const { error } = await admin.from('waitlist').upsert({ email }, { onConflict: 'email', ignoreDuplicates: true });
  if (error) {
    console.error('[api/waitlist] insert', error.code, error.message);
    return json({ ok: false, error: UNAVAILABLE }, 500);
  }
  return json({ ok: true });
}
