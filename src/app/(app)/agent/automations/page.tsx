import type { Metadata } from 'next';
import { AgentTasksPanel, type TaskRow } from '@/components/agent-tasks-panel';
import { AutopilotPanel, type InboxRun } from '@/components/autopilot-panel';
import { PageHeader, Section } from '@/components/page-header';
import { requireCreator } from '@/lib/auth';
import { describeBeat } from '@/lib/heartbeat';
import { lastBeat } from '@/lib/server/heartbeat';
import { createAdminClient } from '@/lib/supabase/admin';

export const metadata: Metadata = { title: 'Automations' };
export const dynamic = 'force-dynamic';

export default async function AutomationsPage() {
  const ctx = await requireCreator();
  if (!ctx) return null;
  const { profile, supabase } = ctx;
  const [ap, runs, taskRows] = await Promise.all([
    supabase.from('agent_autopilot').select('goal, level, paused').eq('creator_id', profile.id).maybeSingle(),
    supabase.from('agent_autopilot_runs').select('id, status, report, made, created_at').eq('creator_id', profile.id).order('created_at', { ascending: false }).limit(7),
    supabase.from('agent_tasks').select('id, instruction, repeat, status, run_hour, next_run_at, last_run_at, last_status, last_report, last_made').eq('creator_id', profile.id).order('created_at', { ascending: false }).limit(20),
  ]);
  const autopilot = (ap.data as { goal: string; level: string; paused: boolean } | null) ?? { goal: '', level: 'off', paused: false };
  const admin = createAdminClient();
  const beatState = describeBeat(admin ? await lastBeat(admin, 'agent-tasks') : null, Date.now());

  return (
    <>
      <PageHeader title="Automations" description="Work your agent does while you are away. It prepares things; anything that sends, posts or changes a record waits for you." />
      <div className="mb-10">
        <Section title="Tasks" description="Give it a job, once or on repeat. It leaves a report.">
          <p role="status" className={`mb-3 text-sm ${beatState.state === 'ok' ? 'text-muted-foreground' : 'text-destructive'}`}>{beatState.text}</p>
          <AgentTasksPanel tasks={(taskRows.data ?? []) as TaskRow[]} />
        </Section>
      </div>
      <Section title="Goal and background work" description="Set a goal and let the agent prepare work toward it.">
        <AutopilotPanel initial={autopilot} runs={(runs.data ?? []) as InboxRun[]} />
      </Section>
    </>
  );
}
