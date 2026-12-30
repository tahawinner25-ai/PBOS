import type { Metadata } from 'next';
import { DemoSandbox } from '@/components/demo-sandbox';
import { DemoShell } from '@/components/demo-shell';
import { PageHeader } from '@/components/page-header';
import { loadDemoPage } from '@/lib/server/demo-page';

export const metadata: Metadata = { title: 'Dashboard · PBOS demo', robots: { index: false, follow: false } };
// Evaluated on every request: the demo's expiry is checked here and in the middleware, never from a cache.
export const dynamic = 'force-dynamic';

export default async function DemoDashboardPage() {
  const { remainingMs, now, view } = await loadDemoPage('/demo/workspace');
  const { data } = view;

  return (
    <DemoShell remainingMs={remainingMs}>
      <PageHeader title="Today, Alex" description="Alex is an invented creator. This is what PBOS finds in Alex’s sample records, using the same checks as a real workspace. Nothing is saved." />

      <DemoSandbox initial={data} nowISO={now.toISOString()} />

    </DemoShell>
  );
}
