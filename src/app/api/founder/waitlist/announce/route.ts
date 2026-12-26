import { getCreatorContext } from '@/lib/auth';
import { siteUrl } from '@/lib/env';
import { json, readJsonObject, sameOrigin } from '@/lib/server/http';
import { isFounder } from '@/lib/server/founder';
import { mailer, sendMail } from '@/lib/server/mailer';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { confirmedOnly } from '@/lib/server/waitlist-standing';
import { createAdminClient } from '@/lib/supabase/admin';
import { waitlistEmail } from '@/lib/waitlist';
import { leaveLinks, openMail } from '@/lib/waitlist-mail';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

const BATCH = 20;
type Row = { id: string; email: string; token: string };

/**
 * "PBOS is open", for the owner only and only on a button press. Body: { test: "me@..." } sends one sample and changes nothing;
 * { confirm: true } sends the next batch. A row is marked before its email goes out, so two clicks cannot send it twice.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
  const ctx = await getCreatorContext();
  const db = createAdminClient();
  if (!ctx || !db || !(await isFounder(db, ctx.user.id, ctx.profile.id))) return json({ error: 'Not found.' }, 404);
  if (!(await sharedRateLimit(`waitlist-announce:${ctx.profile.id}`, 100, 3_600_000)).allowed) return json({ error: 'Too many sends in an hour. Try again later.' }, 429);
  const config = mailer();
  if (!config) return json({ error: 'Email is not set up.' }, 503);
  const body = (await readJsonObject(request, 1_000)) ?? {};
  const site = siteUrl();

  if (body.test !== undefined) {
    const to = waitlistEmail(body.test);
    if (!to) return json({ error: 'Enter your email address.' }, 400);
    const links = leaveLinks(site, '00000000-0000-0000-0000-000000000000');
    const sent = await sendMail(config, { to, ...openMail(site, links.page), unsubscribeUrl: links.oneClick });
    return sent.ok ? json({ sent: 1 }) : json({ error: `The email service refused it (status ${sent.status}). Check the key and the sender address.` }, 502);
  }
  if (body.confirm !== true) return json({ error: 'Tick the box to confirm first.' }, 400);

  // In queue order, so the places people were shown mean something.
  const next = await db.rpc('waitlist_ranked', { p_confirmed_only: confirmedOnly() }).is('notified_at', null).order('place', { ascending: true }).limit(BATCH);
  if (next.error) return json({ error: 'The list could not be read.' }, 500);
  const ids = ((next.data ?? []) as { id: string }[]).map((r) => r.id);
  if (ids.length === 0) return json({ sent: 0, remaining: 0 });
  const claim = await db.from('waitlist').update({ notified_at: new Date().toISOString() }).in('id', ids).is('notified_at', null).select('id, email, token');
  if (claim.error) return json({ error: 'The list could not be updated.' }, 500);
  const rows = ((claim.data ?? []) as Row[]).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));

  const started = Date.now();
  let sent = 0;
  let status: number | null = null;
  for (const row of rows) {
    if (Date.now() - started > 40_000) break;
    const links = leaveLinks(site, row.token);
    const result = await sendMail(config, { to: row.email, ...openMail(site, links.page), unsubscribeUrl: links.oneClick, idempotencyKey: `waitlist-open/${row.id}` });
    if (!result.ok) { status = result.status; break; }
    sent += 1;
    // Both providers limit requests per second.
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  // Release the ones that were not sent, so the next press picks them up.
  const unsent = rows.slice(sent).map((r) => r.id);
  if (unsent.length) await db.from('waitlist').update({ notified_at: null }).in('id', unsent);
  const left = await db.from('waitlist').select('id', { count: 'exact', head: true }).is('notified_at', null);
  return json({ sent, remaining: left.count ?? 0, ...(status === null ? {} : { error: `Sending stopped: the email service answered ${status}. Your daily quota may be used up.` }) });
}
