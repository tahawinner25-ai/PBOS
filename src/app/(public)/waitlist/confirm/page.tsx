import type { Metadata } from 'next';
import { PublicShell } from '@/components/public-shell';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Confirm your email', robots: { index: false }, referrer: 'no-referrer' };

export default async function ConfirmWaitlistPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  return (
    <PublicShell>
      <div className="mx-auto max-w-lg space-y-4 px-5 py-16">
        <h1>Confirm your email</h1>
        {code ? (
          <form method="post" action={`/api/waitlist/confirm?code=${encodeURIComponent(code)}`} className="space-y-4">
            <p>Press the button to confirm your place on the waitlist.</p>
            <Button type="submit">Confirm my email</Button>
          </form>
        ) : (
          <p>Open this page from the link in our email.</p>
        )}
      </div>
    </PublicShell>
  );
}
