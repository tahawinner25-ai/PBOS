/**
 * "Make it 30 seconds": a deterministic way to shorten the timeline to a target length.
 * Whole clips are dropped from the end while that keeps the video at or above the target, then the remaining
 * clips are shortened evenly from their tails. Pure; the operations still go through the normal validation.
 */
import type { EditOperation, SnapshotClip } from './edit-proposal';

export interface FitPlan {
  operations: EditOperation[];
  before: number;
  after: number;
  removed: number;
  trimmed: number;
}

const MIN_KEEP = 0.5;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const length = (c: SnapshotClip) => c.end - c.start;

export function fitToDuration(clips: SnapshotClip[], target: number): FitPlan {
  const before = clips.reduce((a, c) => a + length(c), 0);
  const none: FitPlan = { operations: [], before, after: before, removed: 0, trimmed: 0 };
  if (!(target > 0) || clips.length === 0 || before <= target + 0.05) return none;

  const operations: EditOperation[] = [];
  let kept = clips.slice();
  let total = before;
  while (kept.length > 1 && total - length(kept[kept.length - 1]) >= target) {
    const last = kept[kept.length - 1];
    operations.push({ op: 'remove_clip', clipId: last.id });
    total -= length(last);
    kept = kept.slice(0, -1);
  }
  const removed = operations.length;

  let trimmed = 0;
  if (total > target + 0.05) {
    const ratio = target / total;
    for (const c of kept) {
      const next = Math.max(MIN_KEEP, length(c) * ratio);
      if (next >= length(c) - 0.01) continue;
      operations.push({ op: 'trim_clip', clipId: c.id, start: round3(c.start), end: round3(c.start + next) });
      total -= length(c) - next;
      trimmed += 1;
    }
  }
  return { operations, before, after: round3(total), removed, trimmed };
}
