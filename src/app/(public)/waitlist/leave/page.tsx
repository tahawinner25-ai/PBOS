import type { Metadata } from 'next';
import { PublicShell } from '@/components/public-shell';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Leave the waitlist', robots: { index: false } };

export default async function LeaveWaitlistPage({ searchParams }: { searchParams: Promise<{ token?: string; done?: string }> }) {
  const { token, done } = await searchParams;
  return (
    <PublicShell>
      <div className="mx-auto max-w-lg space-y-4 px-5 py-16">
        <h1>Leave the waitlist</h1>
        {done ? (
          <p role="status">Your address has been removed. You will not get more waitlist emails.</p>
        ) : token ? (
          <form method="post" action={`/api/waitlist/leave?token=${encodeURIComponent(token)}&back=1`} className="space-y-4">
            <p>Press the button to remove your address from the list.</p>
            <Button type="submit">Remove my address</Button>
          </form>
        ) : (
          <p>Open this page from the link in one of our emails.</p>
        )}
      </div>
    </PublicShell>
  );
}
