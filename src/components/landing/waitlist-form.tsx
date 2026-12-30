'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PlaceCard } from './place-card';
import styles from '@/app/(public)/landing.module.css';

type Joined = { already?: boolean; emailed?: boolean; place?: number; total?: number; inviteUrl?: string; statusUrl?: string; confirm?: boolean };

export function WaitlistForm() {
  const [joined, setJoined] = useState<Joined>({});
  const [copied, setCopied] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');

  async function join(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setState('sending');
    setError('');
    try {
      const res = await fetch('/api/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: data.get('email'), website: data.get('website'), ref: new URLSearchParams(window.location.search).get('ref') ?? undefined }) });
      const body = (await res.json()) as Joined & { ok?: boolean; error?: string; owner?: boolean };
      if (res.ok && body.ok && body.owner) return window.location.assign('/login');
      if (res.ok && body.ok) {
        setJoined(body);
        return setState('done');
      }
      setError(body.error ?? 'That did not work. Please try again.');
    } catch {
      setError('No connection. Check your network and try again.');
    }
    setState('idle');
  }

  return (
    <div className={styles.waitlist}>
      {state === 'done' ? (
        <div role="status">
          {joined.already ? (
            <p className={styles.joined}>You’re already on the list.{joined.emailed ? ' Check your email for your place and invite link.' : ''}</p>
          ) : (
            <>
              {joined.place ? <PlaceCard place={joined.place}>We’ll email you when it’s open.</PlaceCard> : <p className={styles.joined}>You’re on the list. We’ll email you when it’s open.</p>}
              {joined.inviteUrl ? (
                <>
                  <p className={`${styles.fine} ${styles.invite}`}>Move up 10 spots for each friend who joins with your link{joined.confirm ? ' and confirms their email' : ''}.</p>
                  <div className={styles.waitForm}>
                    <input readOnly value={joined.inviteUrl} aria-label="Your invite link" className={styles.input} onFocus={(e) => e.target.select()} />
                    <button type="button" className={styles.button} onClick={() => navigator.clipboard?.writeText(joined.inviteUrl ?? '').then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Copied' : 'Copy link'}</button>
                  </div>
                </>
              ) : null}
              {joined.statusUrl ? <p className={styles.fine}><Link href={joined.statusUrl} className={styles.link}>See your place any time</Link>{joined.confirm ? '. We also emailed you a link to confirm.' : ''}</p> : null}
            </>
          )}
        </div>
      ) : (
        <form onSubmit={join} className={styles.waitForm}>
          <label htmlFor="waitlist-email" className="sr-only">Email address</label>
          <input id="waitlist-email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder="name@example.com" className={styles.input} aria-describedby="waitlist-note" />
          {/* Honeypot: hidden from people, filled by bots. */}
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap} />
          <button type="submit" className={styles.button} disabled={state === 'sending'}>{state === 'sending' ? 'Joining…' : 'Join the waitlist'}</button>
        </form>
      )}
      <p className={styles.error} role="alert">{error}</p>
      {state !== 'done' ? (
  <p id="waitlist-note" className={styles.fine}>
          Invite friends to move up, 10 spots each. For ages 16 and over. We use your address only to email you about access, and every email has a link to leave. <a href="/privacy" className={styles.link}>Privacy policy</a>.
        </p>
      ) : null}
    </div>
  );
}
