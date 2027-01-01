import type { Metadata } from 'next';
import Link from 'next/link';
import { AgentWorkspace } from '@/components/agent-workspace';
import { Badge } from '@/components/ui/badge';
import { toFeedItem } from '@/lib/agent/activity';
import { computeInsights } from '@/lib/agent/insights';
import { buildOpening } from '@/lib/agent/opening';
import { requireCreator } from '@/lib/auth';
import { timeAgo, truncate } from '@/lib/format';
import { describeBeat } from '@/lib/heartbeat';
import { loadActions } from '@/lib/server/agent-log';
import { loadPreferences } from '@/lib/server/agent-preferences';
import { aiReady } from '@/lib/server/ai';
import { loadAgentData } from '@/lib/server/data';
import { lastBeat } from '@/lib/server/heartbeat';
import { cleanAsk } from '@/lib/studio/agent-brief';
import { createAdminClient } from '@/lib/supabase/admin';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';
// The agent runs from /api/agent/run; this page only reads.
export const maxDuration = 300;

type Task = { id: string; instruction: string; repeat: string; status: string; next_run_at: string | null; last_run_at: string | null; last_status: string | null };

function Panel({ title, count, open, children }: { title: string; count?: number; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="rounded-xl border border-border bg-card">
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-4 py-3 text-sm font-medium">
        {title}
        {count ? <Badge variant="secondary">{count}</Badge> : null}
      </summary>
      <div className="space-y-2 border-t border-border px-4 py-3 text-sm">{children}</div>
    </details>
  );
}

export default async function AgentHomePage({ searchParams }: { searchParams: Promise<{ ask?: string | string[] }> }) {
  const ask = cleanAsk((await searchParams).ask);
  const ctx = await requireCreator();
  if (!ctx) return null;
  const { profile, supabase } = ctx;
  const [data, actions, taskRows, connRes, prefs] = await Promise.all([
    loadAgentData(supabase, profile),
    loadActions(supabase, profile.id, 40),
    supabase.from('agent_tasks').select('id, instruction, repeat, status, next_run_at, last_run_at, last_status').eq('creator_id', profile.id).eq('status', 'active').order('next_run_at', { ascending: true }).limit(5),
    supabase.from('social_connections').select('platform,status').eq('creator_id', profile.id),
    loadPreferences(supabase, profile.id),
  ]);
  const now = new Date();
  const live = new Set(((connRes.data ?? []) as Array<{ platform: string; status: string }>).filter((r) => r.status === 'active').map((r) => r.platform));
  const opening = buildOpening({ name: profile.name, insights: computeInsights(data, now), connected: { youtube: live.has('youtube'), instagram: live.has('instagram'), gmail: live.has('gmail') }, ideas: data.ideas.length, hasNiche: Boolean(profile.niche) });
  const admin = createAdminClient();
  const beatState = describeBeat(admin ? await lastBeat(admin, 'agent-tasks') : null, Date.now());
  const feed = actions.map(toFeedItem);
  const waiting = feed.filter((x) => x.canApprove);
  const recent = feed.filter((x) => !x.canApprove).slice(0, 5);
  const tasks = (taskRows.data ?? []) as Task[];
  const hour = now.getUTCHours() + 1; // Shown as a greeting only; a creator's own time zone is not stored.
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">{greeting}{profile.name ? `, ${profile.name.split(' ')[0]}` : ''}</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden="true" className={`size-2 rounded-full ${aiReady() ? 'bg-success' : 'bg-warning'}`} />
            {prefs.name} is {aiReady() ? 'ready' : 'not set up yet'}
          </p>
        </div>
        <Link href="/agent/settings" className="text-sm underline underline-offset-4">Agent settings</Link>
      </div>

      <div className="mx-auto max-w-3xl space-y-4">
        <AgentWorkspace owner={profile.id} aiReady={aiReady()} initialFeed={feed} initialAsk={ask} opening={opening} prefs={prefs} />

        {/* One folded panel keeps the screen about the chat; it opens itself only when something needs you. */}
        <Panel title="Your agent’s work" count={waiting.length} open={waiting.length > 0}>
          {waiting.length > 0 ? (
            <section>
              <h2 className="font-medium">Waiting for you</h2>
              <ul className="mt-1 space-y-2">{waiting.slice(0, 5).map((x) => <li key={x.id}>{x.summary}</li>)}</ul>
              <p className="text-xs text-muted-foreground">Allow or deny each one in the chat.</p>
            </section>
          ) : null}
          <section>
            <h2 className="font-medium">Scheduled</h2>
            {tasks.length === 0 ? <p className="text-muted-foreground">Nothing is scheduled. Ask the agent to do something every day or week.</p> : (
              <ul className="mt-1 space-y-2">
                {tasks.map((t) => (
                  <li key={t.id}>
                    <p>{truncate(t.instruction, 90)}</p>
                    <p className="text-xs text-muted-foreground">{t.repeat}{t.last_run_at ? `, last ran ${timeAgo(t.last_run_at, now)}${t.last_status ? ` (${t.last_status})` : ''}` : ', not run yet'}</p>
                  </li>
                ))}
              </ul>
            )}
            {beatState.state === 'ok' ? null : <p role="status" className="text-xs text-destructive">{beatState.text}</p>}
          </section>
          {recent.length > 0 ? (
            <section>
              <h2 className="font-medium">Recent</h2>
              <ul className="mt-1 space-y-2">{recent.map((x) => <li key={x.id}>{x.summary}</li>)}</ul>
            </section>
          ) : null}
          <p className="flex gap-4"><Link href="/agent/automations" className="underline underline-offset-4">Background work</Link><Link href="/dashboard" className="underline underline-offset-4">Today</Link></p>
        </Panel>
      </div>
    </>
  );
}
