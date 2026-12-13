/** Pure wording for the "background checks" line on the Agent page. The scheduler calls every 10 minutes. */
export const BEAT_EVERY_MINUTES = 10;
/** More than this many minutes without a check and the line warns. Two missed ticks plus slack for a slow one. */
export const BEAT_LATE_AFTER_MINUTES = 25;

export type BeatState = { state: 'ok' | 'late' | 'never'; text: string };

export function describeBeat(lastAtIso: string | null | undefined, nowMs: number): BeatState {
  const t = lastAtIso ? Date.parse(lastAtIso) : NaN;
  if (!Number.isFinite(t)) return { state: 'never', text: 'Background checks have not reached the app yet.' };
  const minutes = Math.max(0, Math.floor((nowMs - t) / 60_000));
  const ago = minutes < 1 ? 'less than a minute ago' : minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'} ago` : `${Math.floor(minutes / 60)} hour${Math.floor(minutes / 60) === 1 ? '' : 's'} ago`;
  if (minutes > BEAT_LATE_AFTER_MINUTES) return { state: 'late', text: `Background checks are late: the last one was ${ago}. Tasks and Prepare runs wait until they resume.` };
  return { state: 'ok', text: `Background checks are running. The last one was ${ago}.` };
}
