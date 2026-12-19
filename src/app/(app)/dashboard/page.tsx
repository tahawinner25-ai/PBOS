import type { Metadata } from 'next';
import Link from 'next/link';
import { respondToSuggestion } from '@/actions/agent';
import { ActionButton } from '@/components/action-button';
import { DraftSheet } from '@/components/draft-sheet';
import { EmptyState } from '@/components/empty-state';
import { PageHeader, Section } from '@/components/page-header';
import { RunLoopButton } from '@/components/run-loop-button';
import { SourceLinks } from '@/components/source-links';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { buildDailyPlan } from '@/lib/agent/daily';
import { computeInsights } from '@/lib/agent/insights';
import { learningLines } from '@/lib/agent/learning';
import { buildOpening } from '@/lib/agent/opening';
import { composeDashboard, latestRun } from '@/lib/agent/run-view';
import { resolveSource } from '@/lib/agent/sources';
import { GetStarted } from '@/components/get-started';
import { buildChecklist } from '@/lib/get-started';
import { aiReady } from '@/lib/server/ai';
import { requireCreator } from '@/lib/auth';
import { plural, timeAgo, truncate } from '@/lib/format';
import { AGENT_CRITICAL_FIELDS, goalSummary, missingProfileFields } from '@/lib/profile';
import { loadAgentData } from '@/lib/server/data';

export const metadata: Metadata = { title: 'Dashboard' };

const DRAFT_TITLE: Record<string, string> = {
  invoices_overdue: 'Overdue invoice follow-up',
  deals_stale: 'Outreach email for a stalled deal',
  format_followup: 'Follow-up hook for your best format',
  ideas_stale: 'Script for an idea that has been waiting',
};

const DECISION_LABEL = { accepted: 'Accepted', ignored: 'Ignored' } as const;

export default async function DashboardPage() {
  const ctx = await requireCreator();
  if (!ctx) return null;
  const { profile, supabase } = ctx;

  const now = new Date();
  const data = await loadAgentData(supabase, profile);
  const plan = buildDailyPlan(data, now);
  const run = latestRun(data.events);
  const view = composeDashboard(run, plan, now);

  // Only the platform and status columns: enough to show what is connected, never a token.
  const { data: connRows } = await supabase.from('social_connections').select('platform,status').eq('creator_id', profile.id);
  const active = new Set((connRows ?? []).filter((r: { status: string }) => r.status === 'active').map((r: { platform: string }) => r.platform));

  // What the agent has done and what still waits for the creator (counts and one report only; never record contents).
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const [pendingRes, doneRes, ordersRes, apRes, reportRes] = await Promise.all([
    supabase.from('agent_actions').select('id', { count: 'exact', head: true }).eq('creator_id', profile.id).eq('status', 'pending'),
    supabase.from('agent_actions').select('id', { count: 'exact', head: true }).eq('creator_id', profile.id).eq('tier', 'create').eq('status', 'done').gte('created_at', weekAgo),
    supabase.from('studio_orders').select('id', { count: 'exact', head: true }).eq('creator_id', profile.id).eq('status', 'queued'),
    supabase.from('agent_autopilot').select('level, paused, goal').eq('creator_id', profile.id).maybeSingle(),
    supabase.from('agent_autopilot_runs').select('report, created_at').eq('creator_id', profile.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const waiting = pendingRes.count ?? 0;
  const madeThisWeek = doneRes.count ?? 0;
  const studioWaiting = ordersRes.count ?? 0;
  const background = (apRes.data as { level: string; paused: boolean; goal: string | null } | null);
  const checklist = buildChecklist({
    hasName: Boolean(profile.name),
    hasNiche: Boolean(profile.niche),
    ideas: data.ideas.length,
    deals: data.deals.length,
    posts: data.posts.length,
    loopRan: Boolean(run),
    goalSet: Boolean(background?.goal?.trim()),
    aiReady: aiReady(),
    connected: { youtube: active.has('youtube'), instagram: active.has('instagram'), gmail: active.has('gmail') },
  });

  const lastReport = (reportRes.data as { report: string; created_at: string } | null);

  const goal = goalSummary(profile);
  const nextQuestion = missingProfileFields(profile).find((f) => AGENT_CRITICAL_FIELDS.includes(f.field));
  const insights = computeInsights(data, now);
  const learned = learningLines(insights);
  const opening = buildOpening({ name: profile.name, insights, connected: { youtube: active.has('youtube'), instagram: active.has('instagram'), gmail: active.has('gmail') }, ideas: data.ideas.length, hasNiche: Boolean(profile.niche) });
  const noAccounts = active.size === 0;
  const hasRecords = plan.hasRecords;
  const hasFindings = view.flags.length > 0;
  const shownDraft = view.draft;

  return (
    <>
      <PageHeader
        title={profile.name ? `Today, ${profile.name.split(' ')[0]}` : 'Today'}
        description={
          <>
            {profile.niche ? <span>Niche: {profile.niche}. </span> : null}
            {goal ? <span>Goal: {goal}</span> : <span>No goal set yet. Add one in Settings so recommendations can point to it.</span>}
          </>
        }
        actions={<RunLoopButton creatorId={profile.id} hasRun={Boolean(run)} />}
      />

      <section aria-labelledby="agent-says" className="mb-8 rounded-xl border border-primary/30 bg-primary/5 p-5">
        <h2 id="agent-says" className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Your agent</h2>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{opening.text.split('\n\n').slice(1, -1).join('\n\n')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {opening.suggestions.slice(0, 3).map((x) => (
            <Button key={x.label} asChild size="sm" variant="outline">
              <Link href={`/agent?ask=${encodeURIComponent(x.message)}`}>{x.label}</Link>
            </Button>
          ))}
          <Button asChild size="sm">
            <Link href="/agent">Talk to your agent</Link>
          </Button>
        </div>
      </section>

      <GetStarted {...checklist} />

      {learned.length > 0 ? (
        <Section id="learned" title="What PBOS has learned about you" description="Worked out from your own posts, with no AI guessing. It updates every time your numbers sync.">
          <ul className="space-y-1.5 text-sm">
            {learned.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section id="agent" title="Your agent" description="What the agent has done for you and what still needs you.">
        <div className="mb-8 grid gap-3 sm:grid-cols-3">
          <Link href="/agent" className="rounded-lg border p-3 text-sm hover:bg-muted/50">
            <p className="text-2xl font-semibold">{waiting}</p>
            <p className="text-muted-foreground">{waiting === 1 ? 'change waiting for your approval' : 'changes waiting for your approval'}</p>
          </Link>
          <Link href="/agent" className="rounded-lg border p-3 text-sm hover:bg-muted/50">
            <p className="text-2xl font-semibold">{madeThisWeek}</p>
            <p className="text-muted-foreground">{madeThisWeek === 1 ? 'item prepared in the last 7 days' : 'items prepared in the last 7 days'}</p>
          </Link>
          <Link href="/studio" className="rounded-lg border p-3 text-sm hover:bg-muted/50">
            <p className="text-2xl font-semibold">{studioWaiting}</p>
            <p className="text-muted-foreground">{studioWaiting === 1 ? 'Studio work order waiting' : 'Studio work orders waiting'}</p>
          </Link>
        </div>
        <p className="-mt-5 mb-8 text-sm text-muted-foreground">
          {background?.level === 'prepare' && !background.paused ? 'Background preparation is on.' : 'Background preparation is off.'}{' '}
          {lastReport ? <>Last report {timeAgo(lastReport.created_at, now)}: {truncate(lastReport.report, 160)} </> : null}
          <Link href="/agent" className="font-medium underline underline-offset-2">Open the agent</Link>
        </p>
      </Section>

      {nextQuestion ? (
        <Alert variant="info" title={nextQuestion.question} className="mb-8">
          PBOS asks for one missing detail at a time instead of guessing it.{' '}
          <Link href="/settings" className="font-medium">
            Answer in Settings
          </Link>
        </Alert>
      ) : null}

      <p className="mb-8 text-sm text-muted-foreground" role="status">
        {view.runAt ? (
          <>
            Last run {timeAgo(view.runAt, now)}
            {run?.source === 'rules' ? ' (rule-based wording)' : ''}.
            {view.stale ? ' That was more than a day ago, so refresh before you act.' : ''}
          </>
        ) : (
          'The loop has not run yet. The flags below come straight from your records; run the loop for recommendations and a draft.'
        )}
        {view.resolved > 0 ? ` ${plural(view.resolved, 'earlier suggestion')} no longer applies, so ${view.resolved === 1 ? 'it was' : 'they were'} removed.` : ''}
      </p>

      {!hasRecords ? (
        <EmptyState
          title={noAccounts ? 'Start by connecting your channel' : 'Nothing to scan yet'}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {noAccounts ? (
                <Button asChild>
                  <Link href="/connections">Connect YouTube or Instagram</Link>
                </Button>
              ) : null}
              <Button asChild variant={noAccounts ? 'outline' : 'default'}>
                <Link href="/ideas">Add an idea</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/deals">Add a deal</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/revenue">Log an invoice</Link>
              </Button>
            </div>
          }
        >
          {noAccounts
            ? 'Connect an account and PBOS imports your recent posts with their real numbers, then shows what is working. You can also add ideas, deals and invoices by hand, or load clearly-labelled demo data from Settings to see the loop work.'
            : 'Your account is connected but no posts have come in yet. Use “Sync now” on the Connections page, or add ideas, deals and invoices by hand.'}
        </EmptyState>
      ) : !hasFindings ? (
        <EmptyState title="All checks passed">
          Nothing in your ideas, posts, deals or invoices needs attention right now. PBOS will flag it here when something does.
        </EmptyState>
      ) : (
        <>
          <Section id="flags" title="Flags" description="Facts found by scanning your records. Each one links to the records behind it.">
            <ul className="ledger" aria-label="Flags">
              {view.flags.map((f) => (
                <li key={f.key} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
                  <Badge variant="outline" className="mt-0.5 shrink-0">
                    {f.pillar}
                  </Badge>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-sm leading-relaxed">{f.message}</p>
                    <SourceLinks refs={f.source_record_ids.map((id) => resolveSource(id, data))} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" />
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section
            id="recommendations"
            title="Recommended next actions"
            description="Up to three, ranked by what your records say matters most. Accepting records your decision; you still do the work yourself."
          >
            {view.suggestions.length > 0 ? (
              <ol className="ledger" aria-label="Recommendations">
                {view.suggestions.map((s) => (
                  <li key={s.event_id} className="space-y-3 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge>{s.pillar}</Badge>
                      {s.decision ? <Badge variant={s.decision === 'accepted' ? 'success' : 'secondary'}>{DECISION_LABEL[s.decision]}</Badge> : null}
                    </div>
                    <p className="font-serif text-lg leading-snug">{s.action}</p>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      <span className="font-medium text-foreground">Why: </span>
                      {s.reason}
                    </p>
                    <div className="space-y-1 text-xs text-muted-foreground">
                      <p className="font-medium text-foreground">Source data</p>
                      <SourceLinks refs={s.source_record_ids.map((id) => resolveSource(id, data))} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button asChild variant="outline" size="sm">
                        <Link href={s.href}>Open the records</Link>
                      </Button>
                      {!s.decision ? (
                        <>
                          <ActionButton size="sm" action={respondToSuggestion.bind(null, s.event_id, 'accepted')} pendingLabel="Saving…">
                            Accept
                          </ActionButton>
                          <ActionButton size="sm" variant="ghost" action={respondToSuggestion.bind(null, s.event_id, 'ignored')} pendingLabel="Saving…">
                            Ignore
                          </ActionButton>
                        </>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            ) : view.newFindings.length === 0 ? (
              <EmptyState title="No open recommendations">
                Every current finding is either paused by your recent Accept or Ignore choices or already handled. The flags above are still true.
              </EmptyState>
            ) : null}

            {view.newFindings.length > 0 ? (
              <div className={view.suggestions.length > 0 ? 'mt-6' : undefined}>
                <h3 className="mb-1 text-sm">{view.suggestions.length > 0 ? 'Found since the last run' : 'Found in your records'}</h3>
                <p className="mb-2 text-sm text-muted-foreground">Run the loop to confirm these, get wording, and store them so you can accept or ignore them.</p>
                <ul className="ledger" aria-label="Findings not yet reviewed">
                  {view.newFindings.map((c) => (
                    <li key={c.key} className="space-y-1.5 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{c.pillar}</Badge>
                        <span className="text-sm">{c.action}</span>
                      </div>
                      <p className="text-sm text-muted-foreground">{c.reason}</p>
                      <SourceLinks refs={c.source_record_ids.map((id) => resolveSource(id, data))} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Section>

          <Section id="draft" title="Drafted for you" description="The single highest-value asset for today. Edit it, then send or post it yourself.">
            {shownDraft ? (
              <DraftSheet
                title={DRAFT_TITLE[shownDraft.key] ?? 'Draft'}
                body={shownDraft.content}
                meta={shownDraft.platform ? `For ${shownDraft.platform}` : null}
                source={run?.source === 'llm' ? 'llm' : 'rules'}
              >
                <div className="space-y-1 text-xs text-paper-foreground/75">
                  <p className="font-medium text-paper-foreground">Built from</p>
                  <SourceLinks refs={shownDraft.source_record_ids.map((id) => resolveSource(id, data))} className="flex flex-wrap items-center gap-x-4 gap-y-1" />
                </div>
              </DraftSheet>
            ) : (
              <EmptyState title="No draft yet">
                {run ? 'Today’s findings do not call for a draft, or the draft did not pass PBOS’s checks. Refresh the loop to try again.' : 'Run the daily loop and PBOS will draft the most useful asset for your records.'}
              </EmptyState>
            )}
          </Section>
        </>
      )}

      {plan.feedback.notes.length > 0 ? (
        <Section id="learning" title="What PBOS learned from your choices">
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            {plan.feedback.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
