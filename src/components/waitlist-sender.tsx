'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Answer = { sent?: number; remaining?: number; error?: string };

/** Founder only: send a test, then send "PBOS is open" in batches while the page stays open. */
export function WaitlistSender({ waiting }: { waiting: number }) {
  const [left, setLeft] = useState(waiting);
  const [to, setTo] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');

  async function post(body: Record<string, unknown>): Promise<Answer> {
    try {
      const res = await fetch('/api/founder/waitlist/announce', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return (await res.json()) as Answer;
    } catch {
      return { error: 'No answer from the server. Reload the page to see what is left.' };
    }
  }

  async function test() {
    setBusy(true);
    const answer = await post({ test: to });
    setSaid(answer.error ?? 'Test sent. Check your inbox and the spam folder.');
    setBusy(false);
  }

  async function sendAll() {
    setBusy(true);
    let total = 0;
    let remaining = left;
    while (remaining > 0) {
      const answer = await post({ confirm: true });
      total += answer.sent ?? 0;
      remaining = answer.remaining ?? remaining;
      setLeft(remaining);
      setSaid(answer.error ? `Sent ${total}. ${answer.error}` : `Sent ${total}, ${remaining} to go.`);
      if (answer.error || !answer.sent) break;
    }
    setBusy(false);
  }

  return (
    <div className="mt-4 space-y-4 rounded-lg border border-border p-4 text-sm">
      <p className="font-medium">Email the list that PBOS is open ({left} not told yet)</p>
      <div className="flex flex-wrap gap-2">
        <label htmlFor="test-to" className="sr-only">Your email, for a test</label>
        <Input id="test-to" type="email" className="min-w-0 flex-1" placeholder="Your email, for a test" value={to} onChange={(e) => setTo(e.target.value)} />
        <Button variant="outline" disabled={busy || !to} onClick={test}>Send a test</Button>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1 size-4" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>Sign-up is open in Clerk, and I want to email everyone who has not been told. This cannot be undone.</span>
      </label>
      <Button disabled={busy || !confirmed || left === 0} onClick={sendAll}>{busy ? 'Working…' : 'Send to the waitlist'}</Button>
      <p role="status" className="text-muted-foreground">{said}</p>
    </div>
  );
}
