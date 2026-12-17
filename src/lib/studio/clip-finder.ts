/**
 * Clip finder: picks the strongest self-contained moments of a long video for short clips, from the WORDS in it
 * (Whisper, run in the creator's browser) and their pauses. Pure and deterministic; nothing here touches media or the
 * network. It cannot judge pictures, only speech, and says so.
 *
 * A clip starts at the start of a sentence and ends at the end of one, so it never cuts a thought in half. Candidates are
 * scored on how strong the opening line is (a question, a number, a bold claim), how dense the speech is, how few
 * fillers and long dead pauses it has, and whether it ends cleanly.
 */
import { MAX_OPERATIONS, MIN_CLIP_SECONDS, type Aspect, type EditOperation, type SnapshotClip } from './edit-proposal';
import type { Word } from './fillers';

export interface Highlight {
  /** Seconds on the timeline. */
  start: number;
  end: number;
  score: number;
  /** The opening line, trimmed, so the creator can recognise the moment. */
  hook: string;
  reasons: string[];
}

export interface ClipWish {
  count: number;
  minSeconds: number;
  maxSeconds: number;
}

export const DEFAULT_WISH: ClipWish = { count: 3, minSeconds: 20, maxSeconds: 60 };
export const MAX_CLIPS_SHOWN = 5;

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'uhm', 'er', 'erm', 'ah', 'hmm']);
const HOOK_WORDS = /\b(stop|never|secret|mistake|mistakes|how|why|nobody|no one|best|worst|biggest|truth|free|only|actually|wrong|unbelievable|crazy|changed|learn|lesson|rule|tip|trick|hack)\b/i;
const WEAK_START = /^(and|so|but|because|then|also|well|anyway|which|or|like|yeah|okay|ok)\b/i;
const norm = (t: string) => t.toLowerCase().replace(/[^a-z']/g, '');
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Splits words into sentences: at . ? ! , or at a pause of 0.8 s or more, or after 40 words. */
export function splitSentences(words: Word[]): Word[][] {
  const out: Word[][] = [];
  let cur: Word[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w.text.trim() || !(w.end >= w.start)) continue;
    cur.push(w);
    const next = words[i + 1];
    const endsSentence = /[.?!]["')\]]*$/.test(w.text.trim());
    const longPause = next ? next.start - w.end >= 0.8 : true;
    if (endsSentence || longPause || cur.length >= 40) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}

interface Scored { score: number; reasons: string[] }

function scoreWindow(sentences: Word[][]): Scored {
  const all = sentences.flat();
  const first = sentences[0];
  const dur = all[all.length - 1].end - all[0].start;
  const hook = first.map((w) => w.text).join(' ').trim();
  const reasons: string[] = [];
  let score = 0;

  if (/\?$/.test(hook)) { score += 0.45; reasons.push('opens with a question'); }
  if (/\d/.test(hook)) { score += 0.2; reasons.push('opens with a number'); }
  if (HOOK_WORDS.test(hook)) { score += 0.3; reasons.push('opens with a strong hook word'); }
  if (first.length >= 4 && first.length <= 16) score += 0.2;
  else if (first.length > 24) score -= 0.2;
  if (WEAK_START.test(hook)) { score -= 0.4; }
  if (FILLERS.has(norm(first[0].text))) score -= 0.3;

  const density = all.length / dur;
  score += clamp((density - 1) / 2, 0, 1) * 1.0;
  if (density >= 2.2) reasons.push('fast, dense speech');

  const fillers = all.filter((w) => FILLERS.has(norm(w.text))).length;
  score -= (fillers / all.length) * 2;

  let maxGap = 0;
  for (let i = 1; i < all.length; i++) maxGap = Math.max(maxGap, all[i].start - all[i - 1].end);
  if (maxGap > 2) { score -= 0.3; } else reasons.push('no long dead pauses');

  const last = sentences[sentences.length - 1];
  if (/[.?!]["')\]]*$/.test(last[last.length - 1].text.trim())) { score += 0.15; reasons.push('ends on a complete sentence'); }
  const bangs = all.filter((w) => /!$/.test(w.text.trim())).length;
  score += Math.min(0.2, bangs * 0.05);

  return { score, reasons };
}

/** The best non-overlapping moments, strongest first. Empty when no sentence-aligned window fits the length wish. */
export function findHighlights(words: Word[], wish: ClipWish, totalSeconds: number): Highlight[] {
  const sentences = splitSentences(words);
  const cands: Highlight[] = [];
  for (let i = 0; i < sentences.length; i++) {
    const startAt = sentences[i][0].start;
    for (let j = i; j < sentences.length; j++) {
      const endAt = sentences[j][sentences[j].length - 1].end;
      const dur = endAt - startAt;
      if (dur > wish.maxSeconds) break;
      if (dur < wish.minSeconds) continue;
      const win = sentences.slice(i, j + 1);
      const { score, reasons } = scoreWindow(win);
      const start = Math.max(0, startAt - 0.15);
      const end = Math.min(totalSeconds, endAt + 0.25);
      if (end - start < MIN_CLIP_SECONDS) continue;
      cands.push({ start: round2(start), end: round2(end), score: round2(score), hook: win[0].map((w) => w.text).join(' ').trim().slice(0, 140), reasons });
    }
  }
  cands.sort((a, b) => b.score - a.score || a.start - b.start);
  const chosen: Highlight[] = [];
  for (const c of cands) {
    if (chosen.length >= clamp(wish.count, 1, MAX_CLIPS_SHOWN)) break;
    if (chosen.some((k) => c.start < k.end && k.start < c.end)) continue;
    chosen.push(c);
  }
  return chosen;
}

/* --------------------------- understanding the request --------------------------- */

const COUNTS: Record<string, number> = { one: 1, a: 1, two: 2, three: 3, four: 4, five: 5 };

/** "find the best clips", "make 3 shorts from this", "pull the viral moments", "clip this video". Not "remove clip 2". */
export function isClipRequest(text: string): boolean {
  const t = text.toLowerCase();
  if (/\b(remove|delete|mute|trim|split|move|reorder|speed|slow|zoom|fade|volume|swap|duplicate)\b[^.]{0,20}\bclip\s*(?:#|number|no\.?)?\s*\d/.test(t)) return false;
  return (
    /\b(find|make|create|cut|pull|extract|turn|generate|give me|pick|get|choose|show me|suggest)\b[^.]{0,50}\b(clips|shorts|highlights|viral moments?|best (?:moments?|parts?|bits?)|key moments?|snippets?)\b/.test(t) ||
    /\bclip (?:it|this|the (?:video|podcast|interview|stream|recording))\b/.test(t) ||
    /\b(best|viral|top|key|strongest) (?:moments?|parts?|bits?)\b/.test(t)
  );
}

/** How many clips and how long. Defaults: 3 clips of 20 to 60 seconds. */
export function detectClipWish(text: string): ClipWish {
  const t = text.toLowerCase();
  const wish = { ...DEFAULT_WISH };
  const n = t.match(/\b(\d+|one|two|three|four|five)\s+(?:\w+\s+)?(?:clips|shorts|highlights|moments|snippets|parts)\b/);
  if (n) wish.count = clamp(Number(n[1]) || COUNTS[n[1]] || 3, 1, MAX_CLIPS_SHOWN);
  const len = t.match(/\b(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m)\b/);
  if (len) {
    const v = parseFloat(len[1]);
    const target = /^m/.test(len[2]) ? v * 60 : v;
    if (target >= 8 && target <= 180) { wish.maxSeconds = target * 1.1; wish.minSeconds = Math.max(6, target * 0.6); }
  } else if (/\bunder a minute\b|\bshort\b/.test(t) && !/\bshorts\b/.test(t)) { wish.maxSeconds = 45; wish.minSeconds = 15; }
  return wish;
}

export const wantsVertical = (text: string): boolean => /\b(vertical|reels?|tiktok|shorts?|stor(?:y|ies)|9:16)\b/i.test(text);

/* --------------------------- turning a pick into edit operations --------------------------- */

/**
 * Keeps only [window.start, window.end] of the current timeline (clips laid end to end): clips fully outside are removed,
 * the ones at the edges are trimmed. Optionally also switches the frame to 9:16. Null when it would take more
 * operations than one proposal allows.
 */
export function keepWindowOperations(clips: SnapshotClip[], window: { start: number; end: number }, aspect?: Aspect): EditOperation[] | null {
  const ops: EditOperation[] = [];
  let offset = 0;
  let kept = 0;
  for (const c of clips) {
    const length = c.end - c.start;
    const from = Math.max(window.start, offset);
    const to = Math.min(window.end, offset + length);
    if (to - from < MIN_CLIP_SECONDS) ops.push({ op: 'remove_clip', clipId: c.id });
    else {
      kept += 1;
      const start = Math.round((c.start + (from - offset)) * 1000) / 1000;
      const end = Math.round((c.start + (to - offset)) * 1000) / 1000;
      if (Math.abs(start - c.start) > 0.001 || Math.abs(end - c.end) > 0.001) ops.push({ op: 'trim_clip', clipId: c.id, start, end });
    }
    offset += length;
  }
  if (kept === 0) return null;
  if (aspect) ops.push({ op: 'set_aspect', aspect });
  return ops.length > MAX_OPERATIONS ? null : ops;
}

/**
 * Turns several picked moments of ONE long clip into a single highlights reel: splits at the moment edges, removes the
 * stretches in between and dips through black between the kept moments. Null unless the timeline is one normal-speed clip.
 */
export function reelOperations(clips: SnapshotClip[], windows: Array<{ start: number; end: number }>, aspect?: Aspect, transitionSeconds = 0.4): EditOperation[] | null {
  if (clips.length !== 1 || (clips[0].speed ?? 1) !== 1 || windows.length < 2) return null;
  const c = clips[0];
  const sorted = windows.map((w) => ({ start: Math.max(c.start, w.start), end: Math.min(c.end, w.end) })).filter((w) => w.end - w.start >= MIN_CLIP_SECONDS).sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const w of sorted) {
    const last = merged[merged.length - 1];
    if (last && w.start <= last.end + 0.001) last.end = Math.max(last.end, w.end);
    else merged.push({ ...w });
  }
  if (merged.length < 2) return null;
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const cuts = [...new Set(merged.flatMap((w) => [w.start, w.end]).filter((t) => t > c.start + 0.001 && t < c.end - 0.001).map(r))].sort((a, b) => a - b);
  const edges = [c.start, ...cuts, c.end];
  // A split names the second half `<id>.2`, and the next split cuts that half, so the pieces are x, x.2, x.2.2, ...
  const ids: string[] = [];
  for (let i = 0; i < edges.length - 1; i++) ids.push(i === 0 ? c.id : `${ids[i - 1]}.2`);
  const ops: EditOperation[] = cuts.map((at) => ({ op: 'split_clip', clipId: '', at }) as EditOperation);
  // Each split cuts the last piece made so far, so piece i (i >= 1) is split from piece i - 1's second half.
  cuts.forEach((at, i) => { (ops[i] as { clipId: string }).clipId = ids[i]; (ops[i] as { at: number }).at = at; });
  const keep = ids.map((_, i) => merged.some((w) => (edges[i] + edges[i + 1]) / 2 > w.start && (edges[i] + edges[i + 1]) / 2 < w.end));
  ids.forEach((id, i) => { if (!keep[i]) ops.push({ op: 'remove_clip', clipId: id }); });
  const kept = ids.filter((_, i) => keep[i]);
  for (let i = 0; i < kept.length - 1; i++) ops.push({ op: 'add_transition', clipId: kept[i], seconds: transitionSeconds });
  if (aspect) ops.push({ op: 'set_aspect', aspect });
  return ops.length > MAX_OPERATIONS ? null : ops;
}

/* --------------------------- scene-change transitions (measured in the browser) --------------------------- */

export const isSceneTransitionRequest = (text: string): boolean =>
  /\b(transitions?|smooth(?:ly)? (?:the )?cuts?|(?:at|on|between) (?:the )?(?:scene|shot)s?(?: changes?)?|scene changes?)\b/i.test(text) && !/\b(fade|zoom|caption|subtitle)s?\b/i.test(text);

export interface SceneCut { t: number; strength?: number }

/**
 * Splits clips where the picture changes scene (cuts measured by the browser, in source seconds) and dips through black
 * at every seam between pieces. Only numbers measured on the creator's own device are used; nothing goes to a server.
 * Null when there is nothing to do or it would not fit in one proposal.
 */
export function sceneTransitionOps(clips: SnapshotClip[], cuts: Record<string, SceneCut[]>, transitionSeconds = 0.4): { operations: EditOperation[]; scenes: number } | null {
  if (clips.length === 0 || clips.length > 20 || clips.some((c) => (c.speed ?? 1) !== 1)) return null;
  const budget = Math.max(0, Math.floor((MAX_OPERATIONS + 1 - clips.length) / 2));
  type Cand = { clip: number; t: number; strength: number };
  const cands: Cand[] = [];
  clips.forEach((c, clip) => {
    const own = (cuts[c.id] ?? []).filter((x) => x.t > c.start + 0.8 && x.t < c.end - 0.8).sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0));
    const kept: number[] = [];
    for (const x of own) if (kept.every((k) => Math.abs(k - x.t) >= 1.5)) { kept.push(x.t); cands.push({ clip, t: Math.round(x.t * 1000) / 1000, strength: x.strength ?? 0 }); }
  });
  const chosen = cands.sort((a, b) => b.strength - a.strength).slice(0, budget);
  const byClip = new Map<number, number[]>();
  for (const x of chosen) byClip.set(x.clip, [...(byClip.get(x.clip) ?? []), x.t].sort((a, b) => a - b));
  const operations: EditOperation[] = [];
  const pieces: Array<{ id: string; length: number }> = [];
  clips.forEach((c, clip) => {
    const at = byClip.get(clip) ?? [];
    let id = c.id;
    let from = c.start;
    for (const t of at) {
      operations.push({ op: 'split_clip', clipId: id, at: t });
      pieces.push({ id, length: t - from });
      id = `${id}.2`;
      from = t;
    }
    pieces.push({ id, length: c.end - from });
  });
  let seams = 0;
  for (let i = 0; i < pieces.length - 1; i++) {
    if (pieces[i].length < transitionSeconds * 2 || pieces[i + 1].length < transitionSeconds * 2) continue;
    operations.push({ op: 'add_transition', clipId: pieces[i].id, seconds: transitionSeconds });
    seams += 1;
  }
  if (seams === 0 || operations.length > MAX_OPERATIONS) return null;
  return { operations, scenes: chosen.length };
}
