import { NextResponse } from 'next/server';
import { clientIp, json } from '@/lib/server/http';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Removes an address from the waitlist. POST only, so that mail scanners following links remove nothing. It is called by the
 * button on /waitlist/leave and by mail apps' one-click unsubscribe (which sends no cookies). The token is the authorisation.
 */
export async function POST(request: Request) {
  if (!(await sharedRateLimit(`waitlist-leave:${clientIp(request)}`, 20, 3_600_000)).allowed) return json({ ok: false, error: 'Too many tries. Please try again later.' }, 429);
  const url = new URL(request.url);
  const token = url.searchParams.get('token') ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return json({ ok: false, error: 'That link is not complete.' }, 400);
  const admin = createAdminClient();
  const failed = !admin || (await admin.from('waitlist').delete().eq('token', token)).error;
  if (failed) return json({ ok: false, error: 'That did not work. Please try again later.' }, 500);
  // The button on the page asks to come back to it; mail apps just need a 200.
  if (url.searchParams.get('back') === '1') return NextResponse.redirect(new URL('/waitlist/leave?done=1', url), 303);
  return json({ ok: true });
}
