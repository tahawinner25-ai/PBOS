import type { Metadata } from 'next';
import { AppShell } from '@/components/app-shell';
import { ClerkShell } from '@/components/clerk-shell';
import { StudioHostProvider } from '@/components/studio-host';
import { SetupNeeded } from '@/components/setup-needed';
import { requireCreator } from '@/lib/auth';

// The workspace is private: keep it out of search results and never cache it.
export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCreator();
  if (!ctx) {
    return (
      <main id="main" tabIndex={-1}>
        <SetupNeeded />
      </main>
    );
  }
  // Changes waiting for the creator's Approve, shown as a badge on Agent. A failed count just hides the badge.
  let waiting = 0;
  try {
    const { count } = await ctx.supabase.from('agent_actions').select('id', { count: 'exact', head: true }).eq('creator_id', ctx.profile.id).eq('status', 'pending');
    waiting = count ?? 0;
  } catch {
    waiting = 0;
  }
  return (
    <ClerkShell>
      <StudioHostProvider>
        <AppShell name={ctx.profile.name} niche={ctx.profile.niche} waiting={waiting}>
          {children}
        </AppShell>
      </StudioHostProvider>
    </ClerkShell>
  );
}
