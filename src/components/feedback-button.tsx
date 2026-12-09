'use client';

import { usePathname } from 'next/navigation';
import { useState, useTransition } from 'react';
import { sendFeedback } from '@/actions/feedback';
import { FEEDBACK_MAX } from '@/lib/feedback';

const KINDS = [['confusing', 'Something confused me'], ['bug', 'Something broke'], ['idea', 'I have an idea'], ['praise', 'Something helped']] as const;

export function FeedbackButton() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string>('confusing');
  const [message, setMessage] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const send = () => start(async () => {
    const r = await sendFeedback({ kind, message, page: path });
    if (r.ok) { setMessage(''); setNote({ ok: true, text: r.message ?? 'Sent.' }); } else setNote({ ok: false, text: r.error });
  });

  return (
    <div className="text-sm">
      <button type="button" onClick={() => { setOpen((v) => !v); setNote(null); }} aria-expanded={open} className="text-muted-foreground hover:text-foreground">Send feedback</button>
      {open ? (
        <div className="mt-2 space-y-2 rounded-md border border-border bg-card p-3">
          <label className="block text-xs font-medium" htmlFor="fb-kind">What is it about?</label>
          <select id="fb-kind" value={kind} onChange={(e) => setKind(e.target.value)} className="w-full rounded border bg-background p-1.5 text-sm">
            {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <label className="block text-xs font-medium" htmlFor="fb-msg">Tell us what happened</label>
          <textarea id="fb-msg" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={FEEDBACK_MAX} rows={4} className="w-full rounded border bg-background p-1.5 text-sm" />
          <p className="text-xs text-muted-foreground">We record the page you are on, nothing else. Do not paste passwords.</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={send} disabled={pending} className="rounded bg-primary px-2.5 py-1 text-xs text-primary-foreground disabled:opacity-60">{pending ? 'Sending…' : 'Send'}</button>
            {note ? <span role="status" className={note.ok ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>{note.text}</span> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
