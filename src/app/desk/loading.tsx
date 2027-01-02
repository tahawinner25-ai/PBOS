import './desk.css';

export default function Loading() {
  return (
    <div className="desk">
      <main id="main" className="desk-page" aria-busy="true" aria-label="Loading your desk">
        <div style={{ height: 44, marginBottom: 24 }} />
        <div className="desk-skeleton" style={{ height: 260 }} />
        <div className="desk-skeleton" style={{ height: 220 }} />
      </main>
    </div>
  );
}
