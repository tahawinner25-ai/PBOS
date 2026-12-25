import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader, Section } from '@/components/page-header';
import { requireCreator } from '@/lib/auth';
import { computeFounderMetrics, studioHealth, type StudioRun, type ActionStamp, type Stamp } from '@/lib/founder-metrics';
import { createAdminClient } from '@/lib/supabase/admin';
import { isFounder } from '@/lib/server/founder';
import { AiCheckPanel } from '@/components/ai-check';
import { WaitlistSender } from '@/components/waitlist-sender';
import { mailer } from '@/lib/server/mailer';

export const metadata: Metadata = { title: 'Founder metrics', robots: { index: false } };
export const dynamic = 'force-dynamic';

const pct = (v: number | null) => (v === null ? 'not enough data' : `${Math.round(v * 100)}%`);
const CAP = 20000;

export default async function FounderPage() {
  const ctx = await requireCreator();
  if (!ctx) return null;
  const db = createAdminClient();
  if (!(await isFounder(db, ctx.user.id, ctx.profile.id))) notFound();
  if (!db) return <p className="text-sm">The service key is not set, so the numbers cannot be read.</p>;

  const [creators, ideas, posts, actions, jobs, subs, feedback, canceled, studioRuns] = await Promise.all([
    db.from('creator_profile').select('id, created_at').limit(CAP),
    db.from('ideas').select('creator_id, created_at').eq('is_demo', false).limit(CAP),
    db.from('posts').select('creator_id, created_at').eq('is_demo', false).limit(CAP),
    db.from('agent_actions').select('creator_id, created_at, tier, status').limit(CAP),
    db.from('publish_jobs').select('creator_id, created_at').limit(CAP),
    db.from('subscriptions').select('creator_id').in('status', ['active', 'trialing']).limit(CAP),
    db.from('feedback').select('id, kind, message, page, created_at').order('created_at', { ascending: false }).limit(25),
    db.from('subscriptions').select('creator_id').eq('status', 'canceled').gte('updated_at', new Date(Date.now() - 30 * 86_400_000).toISOString()).limit(CAP),
    db.from('studio_ai_runs').select('outcome, created_at').gte('created_at', new Date(Date.now() - 7 * 86_400_000).toISOString()).limit(CAP),
  ]);
  const waitlist = await db.from('waitlist').select('id', { count: 'exact', head: true });
  const untold = await db.from('waitlist').select('id', { count: 'exact', head: true }).is('notified_at', null);
  const failed = [creators, ideas, posts, actions, jobs, subs, feedback, canceled, studioRuns].some((r) => r.error);
  const stamp = (rows: unknown): Stamp[] => ((rows ?? []) as Array<{ creator_id: string; created_at: string }>);
  const actionRows = stamp(actions.data) as ActionStamp[];
  const m = computeFounderMetrics({
    now: Date.now(),
    creators: ((creators.data ?? []) as Array<{ id: string; created_at: string }>).map((c) => ({ creator_id: c.id, created_at: c.created_at })),
    activity: [...stamp(ideas.data), ...stamp(posts.data), ...stamp(jobs.data), ...actionRows],
    actions: actionRows,
    paying: (subs.data ?? []).length,
    canceled30d: (canceled.data ?? []).length,
  });

  const health = studioHealth((studioRuns.data ?? []) as StudioRun[], Date.now());
  const rows: Array<[string, string, string]> = [
    ['Sign-ups', String(m.signups), `${m.signups7d} in the last 7 days`],
    ['Activation', pct(m.activationRate), `${m.activated} creators have made a real idea, post, draft or agent action (demo data excluded)`],
    ['Weekly active creators', String(m.weeklyActive), 'did any of that in the last 7 days'],
    ['Week-one retention', pct(m.week1Retention), `of ${m.week1Cohort} creators who signed up 7 to 60 days ago, active in their second week`],
    ['Agent approval rate', pct(m.approvalRate), `${m.approvalDecided} agent changes decided so far (approved vs dismissed)`],
    ['Agent undo rate', pct(m.undoRate), 'of things the agent made, the share the creator undid'],
    ['Studio assistant success', pct(health.successRate), health.total === 0 ? 'no requests in the last 7 days' : `${health.total} requests in 7 days; ${health.failed} failed${health.failed ? ' (' + Object.entries(health.byOutcome).filter(([k]) => k !== 'ok').map(([k, v]) => `${k}: ${v}`).join(', ') + ')' : ''}`],
    ['Paying creators', String(m.paying), `${pct(m.paidConversion)} of all sign-ups`],
    ['Churn (30 days)', pct(m.churn30d), `${m.canceled30d} subscription${m.canceled30d === 1 ? '' : 's'} ended in the last 30 days`],
  ];
  return (
    <>
      <PageHeader title="Founder metrics" description="Counts only: no names or content. The one list of emails is your waitlist download. A rate shows “not enough data” instead of a guess." />
      {failed ? <p className="mb-4 text-sm text-destructive" role="alert">Some tables could not be read, so these numbers may be low.</p> : null}
      <Section title="Waitlist">
        <p className="text-sm">
          {waitlist.error ? 'The waitlist could not be read.' : `${waitlist.count ?? 0} ${waitlist.count === 1 ? 'person is' : 'people are'} waiting.`}{' '}
          <a href="/api/founder/waitlist" className="font-medium underline">Download the emails (CSV)</a>. </p>
        {mailer() ? (
          untold.error ? <p className="mt-3 text-sm text-destructive">Emailing needs migration 0034.</p> : <WaitlistSender waiting={untold.count ?? 0} />
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">Email is off. Add EMAIL_FROM and RESEND_API_KEY or BREVO_API_KEY in Vercel, then redeploy.</p>
        )}
      </Section>
      <Section title="The roadmap metrics">
        <dl className="divide-y rounded-lg border">
          {rows.map(([k, v, note]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-2 p-3">
              <dt className="text-sm font-medium">{k}</dt>
              <dd className="text-right"><span className="text-lg font-semibold">{v}</span><span className="block text-xs text-muted-foreground">{note}</span></dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">Rows are read up to {CAP.toLocaleString()} per table. Time saved, acquisition cost and gross margin are not measured here: they need data PBOS does not collect yet.</p>
      </Section>

      <Section title="AI providers" description="Sends one tiny test request to each text provider. No creator data is sent." className="mt-10">
        <AiCheckPanel />
      </Section>

      <Section title="Feedback from creators" description="The latest 25, newest first. No names or emails are shown." className="mt-10">
        {((feedback.data ?? []) as Array<{ id: string; kind: string; message: string; page: string | null; created_at: string }>).length === 0 ? (
          <p className="text-sm text-muted-foreground">No feedback yet.</p>
        ) : (
          <ul className="space-y-2">
            {((feedback.data ?? []) as Array<{ id: string; kind: string; message: string; page: string | null; created_at: string }>).map((f) => (
              <li key={f.id} className="rounded-md border p-3 text-sm">
                <p className="mb-1 text-xs text-muted-foreground">{f.kind} · {f.page ?? 'unknown page'} · {new Date(f.created_at).toLocaleString()}</p>
                <p className="whitespace-pre-wrap">{f.message}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
