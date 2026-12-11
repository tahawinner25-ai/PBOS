'use client';

import { useState, useTransition } from 'react';
import { saveAutopilot } from '@/actions/autopilot';
import { GOAL_MAX } from '@/lib/agent/autopilot';

export type InboxRun = { id: string; status: string; report: string; made: number; created_at: string };

export function AutopilotPanel({ initial, runs }: { initial: { goal: string; level: string; paused: boolean }; runs: InboxRun[] }) {
  const [goal, setGoal] = useState(initial.goal);
  const [level, setLevel] = useState(initial.level === 'prepare' ? 'prepare' : 'off');
  const [paused, setPaused] = useState(initial.paused);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const save = () => start(async () => {
    const r = await saveAutopilot({ goal, level, paused });
    setMsg(r.ok ? { ok: true, text: r.message ?? 'Saved.' } : { ok: false, text: r.error });
  });

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-lg border p-4">
        <label className="block text-sm font-medium" htmlFor="ap-goal">Your goal</label>
        <textarea id="ap-goal" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={GOAL_MAX} rows={3}
          placeholder="Example: grow my Instagram to 10k followers with 3 short fitness videos a week."
          className="w-full rounded-md border bg-background p-2 text-sm" />
        <fieldset className="space-y-2 text-sm">
          <legend className="font-medium">How much may the agent do on its own?</legend>
          <label className="flex gap-2"><input type="radio" name="ap-level" checked={level === 'off'} onChange={() => setLevel('off')} /><span><b>Off</b>: it only works when you chat with it.</span></label>
          <label className="flex gap-2"><input type="radio" name="ap-level" checked={level === 'prepare'} onChange={() => setLevel('prepare')} /><span><b>Prepare</b>: about once a day it makes ideas, scripts, draft posts and images toward your goal and leaves a report below. It never posts, emails or changes anything you already have.</span></label>
        </fieldset>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} /> Pause (keeps your settings, stops the daily runs)</label>
        <div className="flex items-center gap-3">
          <button type="button" onClick={save} disabled={pending} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-60">{pending ? 'Saving…' : 'Save'}</button>
          {msg && <p role="status" className={msg.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>{msg.text}</p>}
        </div>
        <p className="text-xs text-muted-foreground">Background runs count toward your plan’s agent allowance. Autopilot posting is not available yet; today everything waits for you.</p>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium">Inbox: what the agent prepared</h3>
        {runs.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet. After you turn Prepare on, the first report appears here within a day. Drafts it made are in Ideas, Publish and Library.</p> : (
          <ul className="space-y-3">
            {runs.map((r) => (
              <li key={r.id} className="rounded-md border p-3 text-sm">
                <p className="mb-1 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()} · {r.status === 'done' ? 'finished' : r.status === 'stopped' ? 'stopped early' : 'failed'} · {r.made} item{r.made === 1 ? '' : 's'}</p>
                <p className="whitespace-pre-wrap">{r.report || 'No report.'}</p>
                {r.status === 'stopped' && /used all \d+/.test(r.report ?? '') ? <p className="mt-1 text-xs"><a href="/billing" className="font-medium underline">Skipped because your agent allowance is used up. See plans</a></p> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
