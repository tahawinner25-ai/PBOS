'use client';

import { useState } from 'react';
import styles from '@/app/(public)/landing.module.css';

export function WaitlistForm() {
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');

  async function join(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setState('sending');
    setError('');
    try {
      const res = await fetch('/api/waitlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: data.get('email'), website: data.get('website') }) });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) return setState('done');
      setError(body.error ?? 'That did not work. Please try again.');
    } catch {
      setError('No connection. Check your network and try again.');
    }
    setState('idle');
  }

  return (
    <div className={styles.waitlist}>
      {state === 'done' ? (
        <p className={styles.joined} role="status">You’re on the list. We’ll email you when it’s open.</p>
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
      <p id="waitlist-note" className={styles.fine}>
        We use your address only to email you about access, and every email has a link to leave. <a href="/privacy" className={styles.link}>Privacy policy</a>.
      </p>
    </div>
  );
}
