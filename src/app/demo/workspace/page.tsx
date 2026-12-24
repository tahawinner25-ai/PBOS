import type { Metadata } from 'next';
import Link from 'next/link';
import { DemoSandbox } from '@/components/demo-sandbox';
import { DemoShell } from '@/components/demo-shell';
import { PageHeader, Section } from '@/components/page-header';
import { StatStrip } from '@/components/stat-strip';
import { Badge } from '@/components/ui/badge';
import { formatMoney, formatNumber } from '@/lib/format';
import { revenueTotals, weightedPipeline } from '@/lib/revenue';
import { loadDemoPage } from '@/lib/server/demo-page';

export const metadata: Metadata = { title: 'Dashboard · PBOS demo', robots: { index: false, follow: false } };
// Evaluated on every request: the demo's expiry is checked here and in the middleware, never from a cache.
export const dynamic = 'force-dynamic';

export default async function DemoDashboardPage() {
  const { remainingMs, now, view } = await loadDemoPage('/demo/workspace');
  const { data, analytics } = view;
  const pipeline = weightedPipeline(data.deals);
  const totals = revenueTotals(data.revenue, now);
  const open = data.revenue.filter((e) => e.status !== 'paid').length;

  return (
    <DemoShell remainingMs={remainingMs}>
      <PageHeader title="Today, Alex" description="Alex is an invented creator. This is what PBOS finds in Alex’s sample records, using the same checks as a real workspace. Nothing is saved." />

      <StatStrip className="mb-10" stats={[
        { label: 'Ideas', value: formatNumber(data.ideas.length), hint: <Link href="/demo/workspace/ideas" className="underline">Ideation</Link> },
        { label: 'Posts tracked', value: formatNumber(analytics.totalPosts), hint: <Link href="/demo/workspace/analytics" className="underline">Analytics</Link> },
        { label: 'Open deals', value: formatNumber(data.deals.filter((d) => d.stage !== 'paid').length), hint: <Link href="/demo/workspace/deals" className="underline">Deals</Link> },
        { label: 'Unpaid invoices', value: formatNumber(open), hint: <Link href="/demo/workspace/revenue" className="underline">Revenue</Link> },
      ]} />

      <DemoSandbox initial={data} nowISO={now.toISOString()} />

      <Section title="At a glance" description="Before your changes.">
        <p className="text-sm text-muted-foreground">
          Weighted pipeline: <span className="tabular font-medium text-foreground">{formatMoney(pipeline.total)}</span> (estimate, not guaranteed income).{' '}
          {totals.length > 0 ? <>Outstanding: <span className="tabular font-medium text-foreground">{totals.map((t) => formatMoney(t.outstanding, t.currency)).join(', ')}</span>.</> : null}
        </p>
      </Section>
    </DemoShell>
  );
}
