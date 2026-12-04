/**
 * Silence removal, computed in the browser from the loudness of the creator's own audio. Pure: it takes numbers and
 * returns numbers and edit operations, so it is tested without a browser. The operations still go through
 * validateProposal and are applied only when the creator presses Apply.
 */
import { MAX_OPERATIONS, MIN_CLIP_SECONDS, type EditOperation, type SnapshotClip } from './edit-proposal';

export interface Range {
  start: number;
  end: number;
}

export const MIN_SILENCE_SECONDS = 0.8;
/** A natural breath of quiet kept on each side of a cut, so speech is never clipped. */
export const SILENCE_PAD_SECONDS = 0.15;

/** Value at a fraction (0 to 1) of a sorted copy of the numbers. */
function quantile(values: ArrayLike<number>, q: number): number {
  if (values.length === 0) return 0;
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

/**
 * Finds stretches of at least `minSilence` seconds where the loudness stays far below the speech level.
 * `env` is a loudness value per `hop` seconds. The returned ranges are shrunk by `pad` on both sides.
 * A clip with no sound at all (flat envelope) returns nothing: that is a muted clip, not a pause to remove.
 */
export function findSilences(env: ArrayLike<number>, hop: number, { minSilence = MIN_SILENCE_SECONDS, pad = SILENCE_PAD_SECONDS }: { minSilence?: number; pad?: number } = {}): Range[] {
  if (!Number.isFinite(hop) || hop <= 0 || env.length < 3) return [];
  const loud = quantile(env, 0.9);
  if (!(loud > 0.01)) return [];
  const threshold = Math.max(0.004, loud * 0.12);
  const out: Range[] = [];
  let from = -1;
  const close = (endIndex: number) => {
    if (from < 0) return;
    const start = from * hop;
    const end = endIndex * hop;
    if (end - start >= minSilence) {
      const s = start + pad;
      const e = end - pad;
      if (e - s >= MIN_CLIP_SECONDS) out.push({ start: round3(s), end: round3(e) });
    }
    from = -1;
  };
  for (let i = 0; i < env.length; i++) {
    if (env[i] < threshold) {
      if (from < 0) from = i;
    } else close(i);
  }
  close(env.length);
  return out;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export interface SilencePlan {
  operations: EditOperation[];
  /** Silences found inside the clips, and how many the operation budget allowed. */
  found: number;
  handled: number;
  secondsRemoved: number;
}

/**
 * Turns silent ranges (in source seconds, per clip id) into trim, split and remove operations.
 * A silence at the start or end of a clip becomes a trim; one in the middle becomes two splits and a remove.
 */
export function silenceOperations(clips: SnapshotClip[], silences: Record<string, Range[]>, budget = MAX_OPERATIONS): SilencePlan {
  const ops: EditOperation[] = [];
  let found = 0;
  let handled = 0;
  let removed = 0;
  let left = budget;

  for (const clip of clips) {
    const inside = (silences[clip.id] ?? [])
      .map((r) => ({ start: Math.max(r.start, clip.start), end: Math.min(r.end, clip.end) }))
      .filter((r) => r.end - r.start >= MIN_CLIP_SECONDS)
      .sort((a, b) => a.start - b.start);
    found += inside.length;
    if (inside.length === 0) continue;

    let start = clip.start;
    let end = clip.end;
    const middle: Range[] = [];
    let trimmed = 0;
    for (const r of inside) {
      if (r.start <= clip.start + 0.001) {
        trimmed += r.end - start;
        start = Math.max(start, r.end);
        handled += 1;
      } else if (r.end >= clip.end - 0.001) {
        trimmed += end - r.start;
        end = Math.min(end, r.start);
        handled += 1;
      } else middle.push(r);
    }
    if (end - start < MIN_CLIP_SECONDS) continue;
    const needsTrim = start !== clip.start || end !== clip.end;
    if (needsTrim) {
      if (left < 1) { handled -= inside.length - middle.length; break; }
      ops.push({ op: 'trim_clip', clipId: clip.id, start: round3(start), end: round3(end) });
      left -= 1;
      removed += trimmed;
    }

    let current = clip.id;
    let cursor = start;
    for (const r of middle) {
      // Each middle silence costs two splits and a remove.
      if (left < 3) break;
      if (r.start < cursor + MIN_CLIP_SECONDS || r.end > end - MIN_CLIP_SECONDS) continue;
      ops.push({ op: 'split_clip', clipId: current, at: r.start });
      ops.push({ op: 'split_clip', clipId: `${current}.2`, at: r.end });
      ops.push({ op: 'remove_clip', clipId: `${current}.2` });
      current = `${current}.2.2`;
      cursor = r.end;
      left -= 3;
      handled += 1;
      removed += r.end - r.start;
    }
  }
  return { operations: ops, found, handled, secondsRemoved: round3(removed) };
}
