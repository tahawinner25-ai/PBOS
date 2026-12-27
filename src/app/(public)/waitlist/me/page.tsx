import type { Metadata } from 'next';
import Link from 'next/link';
import { CopyButton } from '@/components/copy-button';
import { PlaceCard } from '@/components/landing/place-card';
import { PublicShell } from '@/components/public-shell';
import { siteUrl } from '@/lib/env';
import { standing } from '@/lib/server/waitlist-standing';
import { createAdminClient } from '@/lib/supabase/admin';
import { isUuid, SPOTS_PER_FRIEND, waitlistLinks } from '@/lib/waitlist';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your place on the waitlist', robots: { index: false }, referrer: 'no-referrer' };

async function load(token: string | undefined) {
  const admin = createAdminClient();
  if (!admin || !token || !isUuid(token)) return null;
  const { data } = await admin.from('waitlist').select('id, token, confirm_token, referral_code').eq('token', token).maybeSingle();
  if (!data) return null;
  const row = data as { id: string; token: string; confirm_token: string; referral_code: string };
  const place = await standing(admin, row.id);
  return place ? { ...place, invite: waitlistLinks(siteUrl(), row).invite, token: row.token } : null;
}

export default async function WaitlistPlacePage({ searchParams }: { searchParams: Promise<{ token?: string; confirmed?: string }> }) {
  const { token, confirmed } = await searchParams;
  const me = await load(token);
  return (
    <PublicShell>
      <div className="mx-auto max-w-lg space-y-4 px-5 py-16">
        {me ? (
          <>
            {confirmed ? <p role="status">Your email is confirmed.</p> : null}
            <h1 className="sr-only">Your place on the waitlist</h1>
            <PlaceCard place={me.place} />
            <p>{me.total} {me.total === 1 ? 'person is' : 'people are'} on the list. Friends counted for you: {me.friends}.</p>
            <p>Each friend who joins with your link moves you up {SPOTS_PER_FRIEND} spots.</p>
            <p className="break-all rounded-lg border border-border p-3 text-sm">{me.invite}</p>
            <CopyButton text={me.invite} label="Copy invite link" />
            <p className="text-sm"><Link href={`/waitlist/leave?token=${me.token}`} className="underline">Leave the waitlist</Link></p>
          </>
        ) : (
          <>
            <h1>Your place</h1>
            <p>Open this page from the link in our email, or <Link href="/#waitlist" className="underline">join the waitlist</Link>.</p>
          </>
        )}
      </div>
    </PublicShell>
  );
}
