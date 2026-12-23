'use client';

import styles from '@/app/(public)/landing.module.css';

/** Native disclosure, so it works by keyboard without extra code. It closes after a link is chosen. */
export function MobileMenu({ links }: { links: ReadonlyArray<{ href: string; label: string }> }) {
  return (
    <details className={styles.menu}>
      <summary aria-label="Menu" className={styles.menuButton}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </summary>
      <ul className={styles.menuList} onClick={(e) => { if ((e.target as HTMLElement).closest('a')) e.currentTarget.closest('details')?.removeAttribute('open'); }}>
        {links.map((l) => <li key={l.href}><a href={l.href}>{l.label}</a></li>)}
      </ul>
    </details>
  );
}
