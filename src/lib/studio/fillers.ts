/**
 * Word-level helpers for speech: finding filler sounds ("um", "uh") and grouping words into captions.
 * Pure. The words come from Whisper running in the creator's browser; nothing here touches the network.
 */
import type { SnapshotClip } from './edit-proposal';
import type { Range } from './silence';

export interface Word {
  text: string;
  /** Seconds on the timeline. */
  start: number;
  end: number;
}

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'uhm', 'er', 'erm', 'ah', 'eh', 'hmm', 'hm', 'mm', 'mhm', 'ehm']);

const normalise = (t: string) => t.toLowerCase().replace(/[^a-z']/g, '');

/** Time ranges of filler sounds, merged when they touch. Real words are never included. */
export function findFillers(words: Word[], { pad = 0.02 }: { pad?: number } = {}): Range[] {
  const out: Range[] = [];
  for (const w of words) {
    if (!FILLERS.has(normalise(w.text)) || !(w.end > w.start)) continue;
    const r = { start: Math.max(0, w.start - pad), end: w.end + pad };
    const last = out[out.length - 1];
    if (last && r.start <= last.end + 0.05) last.end = Math.max(last.end, r.end);
    else out.push(r);
  }
  return out;
}

/** Converts timeline ranges into source-time ranges per clip, using the clips as they are laid end to end. */
export function toSourceRanges(ranges: Range[], clips: SnapshotClip[]): Record<string, Range[]> {
  const out: Record<string, Range[]> = {};
  let offset = 0;
  for (const c of clips) {
    const length = c.end - c.start;
    for (const r of ranges) {
      const from = Math.max(r.start, offset);
      const to = Math.min(r.end, offset + length);
      if (to - from > 0.01) (out[c.id] ??= []).push({ start: c.start + (from - offset), end: c.start + (to - offset) });
    }
    offset += length;
  }
  return out;
}

export interface WordCaption {
  text: string;
  startTime: number;
  duration: number;
}

/** Groups consecutive words into captions of `perCaption` words, timed from the first word to the last. */
export function groupWords(words: Word[], perCaption: number, minDuration = 0.3): WordCaption[] {
  const n = Math.max(1, Math.floor(perCaption));
  const out: WordCaption[] = [];
  const clean = words.filter((w) => w.text.trim() && w.end >= w.start);
  for (let i = 0; i < clean.length; i += n) {
    const group = clean.slice(i, i + n);
    const start = group[0].start;
    const end = group[group.length - 1].end;
    out.push({ text: group.map((w) => w.text.trim()).join(' '), startTime: start, duration: Math.max(minDuration, end - start) });
  }
  // A caption never overlaps the next one.
  for (let i = 0; i < out.length - 1; i++) out[i].duration = Math.max(0.1, Math.min(out[i].duration, out[i + 1].startTime - out[i].startTime));
  return out;
}
