'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { approveAgentAction, dismissAgentAction } from '@/actions/agent-actions';
import { disconnectPlatform } from '@/actions/connections';
import { platformName, type DeskAttention, type DeskConnection } from '@/lib/desk';

export type DeskDraft = { id: string; summary: string; body: string | null };
export type DeskStream = { key: string; title: string; count: number; latest: string | null; href: string; empty: string; /** Hidden until tapped. */ private?: boolean };
export type DeskData = { greeting: string; attention: DeskAttention[]; drafts: DeskDraft[]; streams: DeskStream[]; connections: DeskConnection[] };

const FEEDS: Record<string, string> = {
  youtube: 'Feeds your content and analytics.',
  instagram: 'Feeds your content and analytics.',
  gmail: 'Lets the agent search mail when you ask, and send what you approve.',
  calendar: 'Shows what is coming up, and takes the dates you approve.',
};
const UNDO_MS = 5000;
const TOOLS = [['/agent', 'Talk to your agent'], ['/studio', 'Studio'], ['/publish', 'Posting'], ['/library', 'Library'], ['/analytics', 'Analytics'], ['/settings', 'Settings']] as const;

export function DeskView({ data }: { data: DeskData }) {
  const [gone, setGone] = useState<string[]>([]);
  const [waiting, setWaiting] = useState<{ id: string; kind: 'approve' | 'skip' } | null>(null);
  const [note, setNote] = useState('');
  const [shownMoney, setShownMoney] = useState(false);
  const [cut, setCut] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const drafts = data.drafts.filter((d) => !gone.includes(d.id));
  const draft = drafts[0];
  const [now, ...rest] = data.attention;

  /** The card leaves at once; the real action runs only after the undo time, so Undo truly means nothing happened. */
  function decide(id: string, kind: 'approve' | 'skip') {
    if (waiting) return;
    setGone((g) => [...g, id]);
    setWaiting({ id, kind });
    setNote('');
    timer.current = setTimeout(async () => {
      setWaiting(null);
      const r = await (kind === 'approve' ? approveAgentAction(id) : dismissAgentAction(id)).catch(() => ({ ok: false as const, error: 'We could not reach the server.', message: undefined }));
      if (r.ok) setNote(kind === 'approve' ? (r.message ?? 'Done.') : 'Skipped.');
      else { setGone((g) => g.filter((x) => x !== id)); setNote(`That did not go through. ${r.error ?? 'Try again.'}`); }
    }, UNDO_MS);
  }
  function undo() {
    if (!waiting) return;
    if (timer.current) clearTimeout(timer.current);
    setGone((g) => g.filter((x) => x !== waiting.id));
    setWaiting(null);
    setNote('Undone. Nothing changed.');
  }
  async function disconnect(platform: string) {
    if (!window.confirm(`Disconnect ${platformName(platform)}? PBOS stops reading and sending through it.`)) return;
    const r = await disconnectPlatform(platform).catch(() => ({ ok: false as const, error: 'We could not reach the server.' }));
    if (r.ok) setCut((c) => [...c, platform]);
    else setNote(r.error ?? 'Could not disconnect. Try again.');
  }

  const links = data.connections.filter((c) => !cut.includes(c.platform));

  return (
    <div className="desk">
      <main id="main" tabIndex={-1} className="desk-page">
        <header className="desk-top">
          <p className="desk-quiet">{data.greeting}</p>
          <button type="button" className="desk-text-button" onClick={() => drawer.current?.showModal()}>Tools</button>
        </header>

        <section className="desk-card desk-now desk-rise" aria-labelledby="now">
          <p className="desk-label">What needs you now</p>
          {now ? (
            <>
              <h1 id="now">{now.headline}</h1>
              <p>{now.detail}</p>
              <Link className="desk-button" href={now.href}>{now.action}</Link>
            </>
          ) : (
            <>
              <h1 id="now">{draft ? 'one draft is ready for you' : 'nothing needs you right now'}</h1>
              <p>{draft ? 'Have a look just below.' : 'Want a fresh idea while it is calm?'}</p>
              {draft ? <a className="desk-button" href="#next">Review it</a> : <Link className="desk-button" href={`/agent?ask=${encodeURIComponent('Give me one idea to post next, based on what worked.')}`}>Get one idea</Link>}
            </>
          )}
          {rest.length > 0 ? (
            <details className="desk-more">
              <summary>{rest.length} more after this</summary>
              <ul>{rest.slice(0, 5).map((a) => <li key={a.key}><Link href={a.href}>{a.headline}</Link></li>)}</ul>
            </details>
          ) : null}
        </section>

        {draft ? (
          <section id="next" key={draft.id} className="desk-card desk-rise" style={{ animationDelay: '50ms' }} aria-labelledby="next-title">
            <p className="desk-label">Next, ready for your yes{drafts.length > 1 ? ` · ${drafts.length - 1} more behind it` : ''}</p>
            <h2 id="next-title">{draft.summary}</h2>
            {draft.body ? <blockquote>{draft.body}</blockquote> : null}
            <div className="desk-row">
              <button type="button" className="desk-button" disabled={Boolean(waiting)} onClick={() => decide(draft.id, 'approve')}>Approve</button>
              <Link className="desk-soft" href={`/agent?ask=${encodeURIComponent(`Change this before doing it: ${draft.summary}`.slice(0, 500))}`}>Edit</Link>
              <button type="button" className="desk-soft" disabled={Boolean(waiting)} onClick={() => decide(draft.id, 'skip')}>Skip</button>
            </div>
          </section>
        ) : null}

        <section aria-label="Your streams" className="desk-streams">
          {data.streams.map((s, i) => (
            <div key={s.key} className="desk-stream desk-rise" style={{ animationDelay: `${100 + i * 50}ms` }}>
              <h2>{s.title} <span>{s.count}</span></h2>
              {s.private && !shownMoney && s.latest ? <button type="button" className="desk-text-button" onClick={() => setShownMoney(true)}>Show amounts</button> : <p>{s.latest ?? s.empty}</p>}
              <Link href={s.href} aria-label={`Open ${s.title}`}>open</Link>
            </div>
          ))}
        </section>

        <section aria-labelledby="linked" className="desk-links">
          <h2 id="linked" className="desk-label">Linked accounts</h2>
          {links.length === 0 ? <p>Nothing is linked yet. <Link href="/connections">Link one account</Link></p> : (
            <ul>
              {links.map((c) => (
                <li key={c.platform}>
                  <details>
                    <summary><i data-ok={c.status === 'active'} aria-hidden="true" />{platformName(c.platform)}<span className="desk-hidden">, {c.status === 'active' ? 'connected' : 'needs sign in'}</span></summary>
                    <div>
                      <p>{c.name ? `${c.name}. ` : ''}{FEEDS[c.platform] ?? ''}</p>
                      <button type="button" className="desk-text-button" onClick={() => void disconnect(c.platform)}>Disconnect</button>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="desk-toast" role="status" data-on={Boolean(waiting || note)}>
          {waiting ? <><span>{waiting.kind === 'approve' ? 'Approved. Doing it in a few seconds.' : 'Skipping.'}</span><button type="button" onClick={undo}>Undo</button></> : note ? <><span>{note}</span><button type="button" onClick={() => setNote('')}>Close</button></> : null}
        </div>
      </main>

      <dialog ref={drawer} className="desk-drawer" aria-label="Tools" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>
          <form method="dialog"><button className="desk-text-button">Close</button></form>
          <ul>{TOOLS.map(([href, label]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
        </div>
      </dialog>
    </div>
  );
}
