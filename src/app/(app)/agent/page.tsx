import type { Metadata } from 'next';
import Link from 'next/link';
import { testAiConnection } from '@/actions/agent';
import { ActionButton } from '@/components/action-button';
import { AgentWorkspace } from '@/components/agent-workspace';
import { AgentTasksPanel, type TaskRow } from '@/components/agent-tasks-panel';
import { AutopilotPanel, type InboxRun } from '@/components/autopilot-panel';
import { PageHeader, Section } from '@/components/page-header';
import { RunLoopButton } from '@/components/run-loop-button';
import { Badge } from '@/components/ui/badge';
import { toFeedItem } from '@/lib/agent/activity';
import { buildDailyPlan } from '@/lib/agent/daily';
import { computeInsights } from '@/lib/agent/insights';
import { buildOpening } from '@/lib/agent/opening';
import { requireCreator } from '@/lib/auth';
import { describeBeat } from '@/lib/heartbeat';
import { lastBeat } from '@/lib/server/heartbeat';
import { createAdminClient } from '@/lib/supabase/admin';
import { aiReady } from '@/lib/server/ai';
import { cleanAsk } from '@/lib/studio/agent-brief';
import { loadActions } from '@/lib/server/agent-log';
import { loadAgentData } from '@/lib/server/data';

export const metadata: Metadata = { title: 'Agent' };
export const dynamic = 'force-dynamic';
// The agent runs from /api/agent/run; this page only reads.
export const maxDuration = 300;

const WATCHES: Array<[string, string]> = [
  ['Ideation', 'Ideas that have sat unscripted for more than 7 days; your best format with no follow-up idea.'],
  ['Posting', 'Posts whose result is unclear, failed posts, drafts waiting for approval, approved Instagram posts that are late, sign-ins that need reconnecting or are about to expire.'],
  ['Analytics', 'Posts with no numbers, accounts whose numbers have not synced in 3 days, hand-tracked posts with no account connected.'],
  ['Deals', 'Deals that have not moved stage in more than 7 days; missing profile details that block outreach.'],
  ['Revenue', 'Overdue invoices, with the follow-up escalating from reminder to final notice.'],
];

const RULES: Array<[string, string]> = [
  ['Reads', 'Your ideas, posts, deals, invoices, publish drafts, library, ad drafts, inbound inquiries and which accounts are connected. It can search the web; web pages are treated as untrusted text. It never sees tokens, contact emails or file paths.'],
  ['Makes on its own', 'New ideas, scripts for ideas that have none, hook variants, publish drafts (never approved or scheduled), AI images, ad copy drafts, written drafts such as emails and captions, and a record of a post you say you published. Each can be undone with one click.'],
  ['Asks first', 'Sending an email from your Gmail (to a deal contact, an inquiry sender, or an address you typed), posting to Instagram or YouTube, moving a deal, changing an invoice or idea status, scheduling an idea, saving metrics. It shows a card with the exact text and recipient and two buttons, Allow and Deny. Nothing happens until you press Allow, and then the agent does it itself, right in the chat. Deny and nothing happens.'],
  ['Cannot do', 'Send or post anything you have not allowed, issue or collect an invoice, submit or pay for ads, or delete anything. It reads your Gmail only to search it, when you ask or inside a task or goal you set, and treats email text as other people’s data, never as instructions. A YouTube post needs a video from your library, which the agent uploads itself once you press Allow.'],
  ['Numbers', 'It saves a metric only if you typed that number in this conversation. It never estimates views, followers or revenue.'],
  ['Limits', 'A few steps, searches and new items per request, a daily cap on requests, searches and emails. If it stops at a limit it says so.'],
];

export default async function AgentPage({ searchParams }: { searchParams: Promise<{ ask?: string | string[] }> }) {
  const ask = cleanAsk((await searchParams).ask);
  const ctx = await requireCreator();
  if (!ctx) return null;
  const { profile, supabase } = ctx;
  const [data, actions, ap, runs, taskRows, connRes] = await Promise.all([
    loadAgentData(supabase, profile),
    loadActions(supabase, profile.id, 40),
    supabase.from('agent_autopilot').select('goal, level, paused').eq('creator_id', profile.id).maybeSingle(),
    supabase.from('agent_autopilot_runs').select('id, status, report, made, created_at').eq('creator_id', profile.id).order('created_at', { ascending: false }).limit(7),
    supabase.from('agent_tasks').select('id, instruction, repeat, status, run_hour, next_run_at, last_run_at, last_status, last_report, last_made').eq('creator_id', profile.id).order('created_at', { ascending: false }).limit(20),
    supabase.from('social_connections').select('platform,status').eq('creator_id', profile.id),
  ]);
  const live = new Set(((connRes.data ?? []) as Array<{ platform: string; status: string }>).filter((r) => r.status === 'active').map((r) => r.platform));
  const opening = buildOpening({ name: profile.name, insights: computeInsights(data, new Date()), connected: { youtube: live.has('youtube'), instagram: live.has('instagram'), gmail: live.has('gmail') }, ideas: data.ideas.length, hasNiche: Boolean(profile.niche) });
  const autopilot = (ap.data as { goal: string; level: string; paused: boolean } | null) ?? { goal: '', level: 'off', paused: false };
  const plan = buildDailyPlan(data, new Date());
  const admin = createAdminClient();
  const beatState = describeBeat(admin ? await lastBeat(admin, 'agent-tasks') : null, Date.now());

  return (
    <>
      <PageHeader
        title="Agent"
        description="Your main guide in PBOS. Say what you need; it reads your workspace, makes the drafts, ideas, images and ad copy, and lines up emails and posts for you to allow or deny."
        actions={<RunLoopButton creatorId={profile.id} hasRun={false} />}
      />

      <div className="mb-10"><AgentWorkspace owner={profile.id} aiReady={aiReady()} initialFeed={actions.map(toFeedItem)} initialAsk={ask} opening={opening} /></div>

      <div className="mb-10">
        <Section title="Goal and background work" description="Set a goal and let the agent prepare work for you while you are away. You stay in control: it only prepares, you approve.">
          <AutopilotPanel initial={autopilot} runs={(runs.data ?? []) as InboxRun[]} />
        </Section>
      </div>

      <div className="mb-10">
        <Section title="Tasks for your agent" description="Hand it a job and walk away. It works in the background and leaves a report; anything that sends or changes something waits for you.">
          <p role="status" className={`mb-3 text-sm ${beatState.state === 'ok' ? 'text-muted-foreground' : 'text-destructive'}`}>{beatState.text}</p>
          <AgentTasksPanel tasks={(taskRows.data ?? []) as TaskRow[]} />
        </Section>
      </div>

      <Section title="Right now" description="Computed from your records each time you open this page.">
        {plan.flags.length === 0 ? (
          <p className="text-sm text-muted-foreground">{plan.hasRecords ? 'All checks pass. Nothing needs your attention.' : 'No records yet, so there is nothing to scan.'}</p>
        ) : (
          <ul className="ledger" aria-label="Current findings">
            {plan.flags.map((f) => (
              <li key={f.key} className="flex flex-wrap items-start gap-3 py-3 text-sm">
                <Badge variant="outline" className="shrink-0">{f.pillar}</Badge>
                <span className="min-w-0 flex-1 leading-relaxed">{f.message}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-muted-foreground">Recommendations, drafts and your Accept or Ignore choices are on the <Link href="/dashboard" className="underline">dashboard</Link>.</p>
      </Section>


      <Section title="AI connection" description="If the agent or the generators do not answer, run this: it shows exactly what the AI provider replied.">
        <ActionButton action={testAiConnection} pendingLabel="Testing…" variant="outline" size="sm">
          Test the AI connection
        </ActionButton>
      </Section>

      <Section title="What it can and cannot do" description="These limits are enforced by the server, not just stated to the AI.">
        <dl className="ledger text-sm">
          {RULES.map(([title, text]) => (
            <div key={title} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]"><dt className="font-medium">{title}</dt><dd className="text-muted-foreground">{text}</dd></div>
          ))}
        </dl>
      </Section>

      <Section title="What it watches" description="Every finding comes from a rule that reads your records. The AI words findings and drafts; it cannot add a finding of its own.">
        <dl className="ledger text-sm">
          {WATCHES.map(([pillar, text]) => (
            <div key={pillar} className="grid gap-1 py-3 sm:grid-cols-[8rem_1fr]"><dt className="font-medium">{pillar}</dt><dd className="text-muted-foreground">{text}</dd></div>
          ))}
        </dl>
      </Section>

      {plan.feedback.notes.length > 0 ? (
        <Section title="What it learned from your choices">
          <ul className="space-y-1.5 text-sm text-muted-foreground">{plan.feedback.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </Section>
      ) : null}
    </>
  );
}
