import { after } from 'next/server';
import { siteUrl } from '@/lib/env';
import { json, clientIp, readJsonObject, sameOrigin } from '@/lib/server/http';
import { mailer, sendMail } from '@/lib/server/mailer';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { waitlistEmail } from '@/lib/waitlist';
import { joinedMail, leaveLinks } from '@/lib/waitlist-mail';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UNAVAILABLE = 'The waitlist is not available right now. Please try again later.';

/**
 * Public "Join the waitlist". Stores the address and, when an email service is set up, sends one confirmation to a new address.
 * A new address and one already on the list get the same answer (the email goes out after it), so the form cannot be used
 * to check who joined.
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
  // With ignoreDuplicates, only a newly added row comes back.
  const { data: added, error } = await admin.from('waitlist').upsert({ email }, { onConflict: 'email', ignoreDuplicates: true }).select('id');
  if (error) {
    console.error('[api/waitlist] insert', error.code, error.message);
    return json({ ok: false, error: UNAVAILABLE }, 500);
  }

  const config = mailer();
  const id = (added?.[0] as { id: string } | undefined)?.id;
  if (config && id) {
    after(async () => {
      // A daily ceiling keeps room in the provider's quota and limits abuse of the public form.
      if (!(await sharedRateLimit('waitlist:mail', 200, 86_400_000)).allowed) return;
      const { data: row } = await admin.from('waitlist').select('token').eq('id', id).maybeSingle();
      if (!row) return;
      const links = leaveLinks(siteUrl(), (row as { token: string }).token);
      await sendMail(config, { to: email, ...joinedMail(links.page), unsubscribeUrl: links.oneClick, idempotencyKey: `waitlist-joined/${id}` });
    });
  }
  return json({ ok: true });
}
