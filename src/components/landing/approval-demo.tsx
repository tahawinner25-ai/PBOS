'use client';

import { useState } from 'react';
import styles from '@/app/(public)/landing.module.css';

const DRAFT = 'I almost deleted this video. Then I changed the first three seconds.';
const OTHER = 'Three seconds decide if anyone sees the rest. Here is what I changed.';

/** The signature moment: nothing leaves until the creator says so. Example wording only; nothing is sent anywhere. */
export function ApprovalDemo() {
  const [status, setStatus] = useState<'waiting' | 'approved' | 'held'>('waiting');
  const [alt, setAlt] = useState(false);
  const label = status === 'waiting' ? 'Waiting for you' : status === 'approved' ? 'Approved by you' : 'Kept as a draft';

  return (
    <div className={styles.sheet}>
      <p className={styles.sheetHead}><span>Example</span><span className={styles.state} data-state={status} role="status">{status === 'approved' ? '✓ ' : status === 'held' ? '— ' : '● '}{label}</span></p>
      <h3 className={styles.sheetTitle}>Your idea “First three seconds” has no post yet.</h3>
      <p className={styles.muted}>Why: it has been in your idea bank for 12 days.</p>
      <blockquote className={styles.draft}>{alt ? OTHER : DRAFT}</blockquote>
      <div className={styles.actions}>
        {status === 'waiting' ? (
          <>
            <button type="button" className={styles.button} onClick={() => setStatus('approved')}>Approve draft</button>
            <button type="button" className={styles.ghost} onClick={() => setAlt((v) => !v)}>Try another angle</button>
            <button type="button" className={styles.ghost} onClick={() => setStatus('held')}>Not now</button>
          </>
        ) : (
          <button type="button" className={styles.ghost} onClick={() => setStatus('waiting')}>Undo</button>
        )}
      </div>
      <p className={styles.fine}>{status === 'approved' ? 'Only now can it go out. In PBOS you still choose where and when.' : 'Nothing is posted or sent from this page.'}</p>
    </div>
  );
}
