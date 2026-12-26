import { NextResponse } from 'next/server';
import { clientIp, json } from '@/lib/server/http';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { isUuid } from '@/lib/waitlist';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Confirms an address. POST only, so mail scanners that follow links confirm nothing. The emailed code is the authorisation. */
export async function POST(request: Request) {
  if (!(await sharedRateLimit(`waitlist-confirm:${clientIp(request)}`, 20, 3_600_000)).allowed) return json({ ok: false, error: 'Too many tries. Please try again later.' }, 429);
  const url = new URL(request.url);
  const code = url.searchParams.get('code') ?? '';
  if (!isUuid(code)) return json({ ok: false, error: 'That link is not complete.' }, 400);
  const admin = createAdminClient();
  if (!admin) return json({ ok: false, error: 'That did not work. Please try again later.' }, 503);
  await admin.from('waitlist').update({ confirmed_at: new Date().toISOString() }).eq('confirm_token', code).is('confirmed_at', null);
  const { data } = await admin.from('waitlist').select('token').eq('confirm_token', code).maybeSingle();
  const token = (data as { token: string } | null)?.token;
  return NextResponse.redirect(new URL(token ? `/waitlist/me?token=${token}&confirmed=1` : '/waitlist/me', url), 303);
}
