/**
 * Evens out the loudness of clips, from the loudness of the creator's own audio measured in the browser.
 * Pure: numbers in, edit operations out. The operations still pass validateProposal and wait for Apply.
 */
import { MAX_OPERATIONS, MAX_VOLUME, type EditOperation, type SnapshotClip } from './edit-proposal';

/** The level people expect from clear speech, used when there is only one clip to compare against. */
export const REFERENCE_LEVEL = 0.12;
export const MIN_VOLUME = 0.25;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Speech loudness of an envelope: its 90th percentile, so pauses and brief peaks do not decide it. 0 when empty. */
export function loudnessOf(env: ArrayLike<number>): number {
  if (env.length === 0) return 0;
  const sorted = Array.from(env).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(0.9 * sorted.length))];
}

export interface BalancePlan {
  operations: EditOperation[];
  adjusted: number;
  /** Clips with no readable or usable audio, left alone. */
  skipped: number;
}

/** `levels` maps a clip id to its measured loudness (see loudnessOf). */
export function balanceOperations(clips: SnapshotClip[], levels: Record<string, number>): BalancePlan {
  const measured = clips.filter((c) => (levels[c.id] ?? 0) > 0.01 && c.volume > 0);
  const skipped = clips.length - measured.length;
  if (measured.length === 0) return { operations: [], adjusted: 0, skipped };
  // The loudness the creator would actually hear: the measured level times the current volume.
  const heard = measured.map((c) => levels[c.id] * c.volume).sort((a, b) => a - b);
  const target = measured.length >= 2 ? heard[Math.floor(heard.length / 2)] : REFERENCE_LEVEL;
  const operations: EditOperation[] = [];
  for (const c of measured) {
    const volume = Math.min(MAX_VOLUME, Math.max(MIN_VOLUME, round3((target / levels[c.id]))));
    if (Math.abs(volume - c.volume) / c.volume < 0.1) continue;
    if (operations.length >= MAX_OPERATIONS) break;
    operations.push({ op: 'set_volume', clipId: c.id, volume });
  }
  return { operations, adjusted: operations.length, skipped };
}
