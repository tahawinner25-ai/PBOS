import styles from './place-card.module.css';

/** The visitor's own place in line, shown large. Used on the landing page and the place page. */
export function PlaceCard({ place, children }: { place: number; children?: React.ReactNode }) {
  return (
    <div className={styles.card}>
      <p className={styles.label}>You’re on the list</p>
      <p className={styles.place}>You are <b>#{place}</b></p>
      {children ? <div className={styles.note}>{children}</div> : null}
    </div>
  );
}
