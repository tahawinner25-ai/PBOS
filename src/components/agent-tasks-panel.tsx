'use client';

import { useState, useTransition } from 'react';
import { addAgentTask, deleteAgentTask, setAgentTaskActive } from '@/actions/agent-tasks';
import { TASK_MAX } from '@/lib/agent/tasks';

export type TaskRow = { id: string; instruction: string; repeat: string; run_hour: number | null; status: string; next_run_at: string | null; last_run_at: string | null; last_status: string | null; last_report: string; last_made: number };

/** A run that was claimed but never reported back (the server stopped mid-run) must not look like it is still running. */
const STALE_RUN_MS = 10 * 60_000;
const runState = (t: TaskRow): string => {
  if (!t.last_run_at) return '';
  const when = new Date(t.last_run_at).toLocaleString();
  if (!t.last_status) return Date.now() - Date.parse(t.last_run_at) > STALE_RUN_MS ? ` · last run ${when} (did not finish)` : ` · last run ${when} (running)`;
  return ` · last run ${when} (${t.last_status === 'done' ? 'finished' : t.last_status === 'stopped' ? 'stopped early' : 'failed'}, ${t.last_made} item${t.last_made === 1 ? '' : 's'})`;
};

/** The server stores a UTC hour. This uses the browser's current offset, so a task set across a daylight-saving change can move by an hour. */
const localHourToUtc = (h: number): number => { const d = new Date(); d.setHours(h, 0, 0, 0); return d.getUTCHours(); };

/** A run the plan's agent allowance stopped says so in its report; this is how we recognise it to offer a way forward. */
export const hitAllowance = (report: string): boolean => /used all \d+/.test(report);

const WHEN: Record<string, string> = { once: 'One time', daily: 'Every day', weekly: 'Every week' };

export function AgentTasksPanel({ tasks }: { tasks: TaskRow[] }) {
  const [text, setText] = useState('');
  const [repeat, setRepeat] = useState('once');
  const [hour, setHour] = useState<string>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, clear = false) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { ok: true, text: r.message ?? 'Done.' } : { ok: false, text: r.error ?? 'Failed.' });
    if (r.ok && clear) setText('');
  });

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border p-4">
        <label className="block text-sm font-medium" htmlFor="task-text">Give the agent a task</label>
        <textarea id="task-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={TASK_MAX} rows={2}
          placeholder="Example: Every morning, search YouTube for what is working in my niche, check my inbox for brand replies, and line up follow-up emails for me to approve."
          className="w-full rounded-md border bg-background p-2 text-sm" />
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="How often" value={repeat} onChange={(e) => setRepeat(e.target.value)} className="rounded-md border bg-background p-1.5 text-sm">
            <option value="once">One time</option><option value="daily">Every day</option><option value="weekly">Every week</option>
          </select>
          <select aria-label="Time of day" value={hour} onChange={(e) => setHour(e.target.value)} className="rounded-md border bg-background p-1.5 text-sm">
            <option value="">As soon as possible</option>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{`at ${String(h).padStart(2, '0')}:00 your time`}</option>)}
          </select>
          <button type="button" disabled={pending} onClick={() => run(() => addAgentTask({ instruction: text, repeat, hour: hour === '' ? null : localHourToUtc(Number(hour)) }), true)} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-60">{pending ? 'Working…' : 'Add task'}</button>
          {msg && <p role="status" className={msg.ok ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>{msg.text}</p>}
        </div>
        <p className="text-xs text-muted-foreground">Starts right away and keeps working while you are away or asleep. It can search the web and YouTube, search your Gmail (read only), and make ideas, scripts, drafts and images. Emails, posts and changes to existing records only appear as cards waiting for your approval. Each run counts toward your agent allowance. Free plan: a one-time task starts right away. Repeating tasks and set times keep running while you are away on Pro and Max. A set time is honoured as closely as the server checks for due tasks (about every 10 minutes when the scheduler in docs/OPERATIONS.md is set up, otherwise once a day).</p>
      </div>

      {tasks.length === 0 ? <p className="text-sm text-muted-foreground">No tasks yet.</p> : (
        <ul className="space-y-3">
          {tasks.map((t) => (
            <li key={t.id} className="rounded-md border p-3 text-sm">
              <p className="font-medium">{t.instruction}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {WHEN[t.repeat] ?? t.repeat} · {t.status === 'active' ? (t.next_run_at ? `next run ${new Date(t.next_run_at).toLocaleString()}` : 'queued') : t.status === 'finished' ? 'finished' : 'paused'}
                {runState(t)}
              </p>
              {t.last_report ? <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{t.last_report}</p> : null}
              {t.last_status === 'stopped' && hitAllowance(t.last_report) ? <p className="mt-1 text-xs"><a href="/billing" className="font-medium underline">This task did not run because your agent allowance is used up. See plans</a></p> : null}
              <div className="mt-2 flex gap-3 text-xs">
                {t.status === 'active' ? <button type="button" className="underline" onClick={() => run(() => setAgentTaskActive(t.id, false))}>Pause</button>
                  : <button type="button" className="underline" onClick={() => run(() => setAgentTaskActive(t.id, true))}>{t.status === 'finished' ? 'Run again' : 'Resume'}</button>}
                <button type="button" className="underline" onClick={() => run(() => deleteAgentTask(t.id))}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
