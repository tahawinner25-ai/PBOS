'use client';

import { useState } from 'react';
import styles from '@/app/(public)/landing.module.css';
import { SPOTS_PER_FRIEND } from '@/lib/waitlist';

const START = 500;
const MAX_FRIENDS = 5;

/** An illustration of the queue, using the same number of spots per friend as the real one. Nothing is sent. */
export function QueueDemo() {
  const [friends, setFriends] = useState(0);
  const place = START - friends * SPOTS_PER_FRIEND;
  return (
    <div className={`${styles.queue} ${styles.fx}`}>
      <p className={styles.chip}>Example, not your real place</p>
      <p className={styles.place} aria-live="polite">You are <b key={place}>#{place}</b></p>
      <div className={styles.meter} aria-hidden="true">{Array.from({ length: MAX_FRIENDS }, (_, i) => <i key={i} data-on={i < friends} />)}</div>
      <p className={styles.fine}>{friends === 1 ? '1 friend joined' : `${friends} friends joined`}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.button} disabled={friends >= MAX_FRIENDS} onClick={() => setFriends((n) => n + 1)}>Add a friend</button>
        <button type="button" className={styles.ghost} disabled={friends === 0} onClick={() => setFriends(0)}>Reset</button>
      </div>
    </div>
  );
}
