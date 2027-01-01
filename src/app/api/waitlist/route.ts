import { after } from 'next/server';
import { siteUrl } from '@/lib/env';
import { json, clientIp, readJsonObject, sameOrigin } from '@/lib/server/http';
import { mailer, sendMail } from '@/lib/server/mailer';
import { captureServer } from '@/lib/server/analytics';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { confirmedOnly, standing } from '@/lib/server/waitlist-standing';
import { isOwnerEmail, referralCode, waitlistEmail, waitlistLinks } from '@/lib/waitlist';
import { joinedMail, leaveLinks } from '@/lib/waitlist-mail';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COLUMNS = 'id, token, confirm_token, referral_code';
type Row = { id: string; token: string; confirm_token: string; referral_code: string };
const UNAVAILABLE = 'The waitlist is not available right now. Please try again later.';

/**
 * Public "Join the waitlist". A new address gets its place and invite link straight away (and, when email is set up, by
 * email with a confirm link). An address already on the list is told so and, at most once a day, emailed its own link:
 * its place and links are never shown to whoever typed it.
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

  // Signing in still has to prove who they are: typing the address opens nothing by itself.
  if (isOwnerEmail(email, process.env.OWNER_EMAILS)) return json({ ok: true, owner: true });

  const admin = createAdminClient();
  if (!admin) return json({ ok: false, error: UNAVAILABLE }, 503);
  const code = referralCode(body.ref);
  const inviter = code ? (await admin.from('waitlist').select('id').eq('referral_code', code).maybeSingle()).data : null;
  // With ignoreDuplicates, only a newly added row comes back, so an existing entry's inviter never changes.
  const { data: added, error } = await admin
    .from('waitlist')
    .upsert({ email, referred_by: (inviter as { id: string } | null)?.id ?? null }, { onConflict: 'email', ignoreDuplicates: true })
    .select(COLUMNS);
  if (error) {
    console.error('[api/waitlist] insert', error.code, error.message);
    return json({ ok: false, error: UNAVAILABLE }, 500);
  }

  const config = mailer();
  const fresh = (added?.[0] as Row | undefined) ?? null;
  // The one action that matters most. Only a hash of the row id is sent: no email, no name.
  if (fresh) after(() => captureServer('waitlist_joined', fresh.id));
  if (config) {
    after(async () => {
      const row = fresh ?? ((await admin.from('waitlist').select(COLUMNS).eq('email', email).maybeSingle()).data as Row | null);
      if (!row) return;
      if (!fresh && !(await sharedRateLimit(`waitlist:again:${row.id}`, 1, 86_400_000)).allowed) return;
      // A daily ceiling keeps room in the provider's quota and limits abuse of the public form.
      if (!(await sharedRateLimit('waitlist:mail', 200, 86_400_000)).allowed) return;
      const links = waitlistLinks(siteUrl(), row);
      const leave = leaveLinks(siteUrl(), row.token);
      await sendMail(config, { to: email, ...joinedMail(leave.page, links), unsubscribeUrl: leave.oneClick, idempotencyKey: `waitlist-joined/${row.id}/${new Date().toISOString().slice(0, 10)}` });
    });
  }
  if (!fresh) return json({ ok: true, already: true, emailed: confirmedOnly() });
  const place = await standing(admin, fresh.id);
  const links = waitlistLinks(siteUrl(), fresh);
  return json({ ok: true, ...(place ?? {}), inviteUrl: links.invite, statusUrl: links.status, confirm: confirmedOnly() });
}
