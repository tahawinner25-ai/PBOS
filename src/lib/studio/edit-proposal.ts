/**
 * Studio AI edit proposals. The model never edits anything: it returns a small JSON proposal, and this module is the
 * only thing that decides whether the proposal is acceptable. It has no imports and no DOM or server code, so the same
 * checks run on the server (before a proposal is returned) and again in the browser (before it is applied).
 *
 * Rules enforced here:
 *  - a fixed allowlist of operations; unknown names are rejected;
 *  - every clip id is checked against the current edit (model-supplied ids are never trusted);
 *  - every time is a finite number inside the clip it refers to;
 *  - limits on operation count, text length and number of added captions;
 *  - the proposal carries the revision of the timeline it was written for, so it cannot be applied to a changed edit.
 */

import { LOOK_IDS, LOOKS, isLookId, type LookId } from './looks';
import { cleanSoundQuery, SOUND_KINDS, type SoundKind } from './sounds';

export const PROPOSAL_VERSION = 1;
export const MAX_OPERATIONS = 24;
export const MAX_CLIPS = 40;
export const MAX_TEXT_CHARS = 120;
export const MAX_NEW_TEXTS = 8;
export const MAX_EXISTING_TEXTS = 20;
export const MAX_REQUEST_CHARS = 2000;
export const MIN_CLIP_SECONDS = 0.1;
export const MAX_VOLUME = 2;
export const MIN_ZOOM = 1.02;
export const MAX_ZOOM = 1.6;
export const MAX_FADE_SECONDS = 2;
export const MAX_NEW_AUDIO = 4;
export const EFFECT_NAMES = ['blur'] as const;
export type EffectName = (typeof EFFECT_NAMES)[number];
export const MAX_NEW_EFFECTS = 4;
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
const EPS = 1e-6;

export type Aspect = '9:16' | '1:1' | '16:9';
export const ASPECTS: readonly Aspect[] = ['9:16', '1:1', '16:9'];
export const TEXT_POSITIONS = ['top', 'middle', 'bottom'] as const;
export const TEXT_SIZES = ['small', 'medium', 'large'] as const;
export const TEXT_COLORS = ['white', 'yellow', 'black'] as const;

/** One clip on the main track, as the model is allowed to see it: an id and numbers. No file name, no media. */
export interface SnapshotClip {
  id: string;
  /** Length of the whole source file, seconds. */
  sourceDuration: number;
  /** In and out points inside the source, seconds. */
  start: number;
  end: number;
  /** 0 mutes, 1 is the original level. */
  volume: number;
  /** Playback speed when it is not 1. The clip takes (end - start) / speed seconds on the timeline. */
  speed?: number;
}

export interface SnapshotText {
  text: string;
  start: number;
  end: number;
}

/** The current edit, reduced to what a proposal may refer to. */
export interface EditSnapshot {
  aspect: Aspect | null;
  clips: SnapshotClip[];
  texts: SnapshotText[];
  /** True when the timeline has something the assistant cannot rebuild safely (overlay clips, a custom frame size). */
  complex: boolean;
  /** The colour look currently on the whole video, if any. Optional so older callers keep working. */
  look?: LookId | null;
}

export type EditOperation =
  | { op: 'trim_clip'; clipId: string; start: number; end: number }
  | { op: 'split_clip'; clipId: string; at: number }
  | { op: 'cut_range'; start: number; end: number }
  | { op: 'remove_clip'; clipId: string }
  | { op: 'reorder_clips'; order: string[] }
  | { op: 'set_volume'; clipId: string; volume: number }
  | { op: 'set_aspect'; aspect: Aspect }
  | { op: 'set_look'; look: LookId | 'none' }
  | { op: 'zoom_clip'; clipId: string; scale: number }
  | { op: 'fade_clip'; clipId: string; fadeIn: number; fadeOut: number }
  | { op: 'set_speed'; clipId: string; speed: number }
  | { op: 'add_effect'; effect: EffectName; intensity: number; start: number; end: number }
  | { op: 'add_audio'; kind: SoundKind; query: string; start: number; volume: number }
  | { op: 'add_text'; text: string; start: number; end: number; position: (typeof TEXT_POSITIONS)[number]; size: (typeof TEXT_SIZES)[number]; color: (typeof TEXT_COLORS)[number]; box: boolean; animation?: (typeof TEXT_ANIMATIONS)[number] }
  | { op: 'add_transition'; clipId: string; seconds: number }
  | { op: 'add_shape'; shape: (typeof SHAPES)[number]; size: (typeof SHAPE_SIZES)[number]; color: (typeof SHAPE_COLORS)[number]; position: (typeof TEXT_POSITIONS)[number]; start: number; end: number; animation?: (typeof SHAPE_ANIMATIONS)[number] };

export const OPERATION_NAMES = ['trim_clip', 'split_clip', 'cut_range', 'remove_clip', 'reorder_clips', 'set_volume', 'set_aspect', 'set_look', 'zoom_clip', 'fade_clip', 'set_speed', 'add_audio', 'add_effect', 'add_text', 'add_transition', 'add_shape'] as const;
export const SHAPES = ['rectangle', 'ellipse', 'star'] as const;
export const SHAPE_SIZES = ['bar', 'small', 'medium', 'large'] as const;
export const SHAPE_COLORS = ['white', 'yellow', 'black', 'red'] as const;
export const SHAPE_ANIMATIONS = ['none', 'fade', 'slide_in', 'grow', 'pop'] as const;
export const MAX_NEW_SHAPES = 6;
export const TEXT_ANIMATIONS = ['none', 'fade', 'slide_up', 'pop'] as const;
export const MIN_TRANSITION_SECONDS = 0.15;
export const MAX_TRANSITION_SECONDS = 1;

export interface EditProposal {
  version: typeof PROPOSAL_VERSION;
  /** Revision of the snapshot this proposal was written for. */
  revision: string;
  summary: string;
  operations: EditOperation[];
  /** Something the assistant could not do or needs from the creator (for example: it cannot watch the video). */
  note?: string;
}

/** A clip after the operations ran. `origin` is the id of the clip it came from, so the editor can find the source file. */
export interface PlannedClip extends SnapshotClip {
  origin: string;
  /** Slow push-in: the scale reached at the end of the clip (1 is no zoom). */
  zoom?: number;
  /** Seconds of fade from / to black at the clip's edges. */
  fadeIn?: number;
  fadeOut?: number;
  /** Playback speed of the clip (1 is normal). The clip's length on the timeline is its source span divided by this. */
  speed?: number;
}

export interface PlannedText {
  text: string;
  start: number;
  end: number;
  position: 'top' | 'middle' | 'bottom';
  size: 'small' | 'medium' | 'large';
  color: 'white' | 'yellow' | 'black';
  box: boolean;
  /** How the text enters: fades in, slides up into place, or pops. Omitted means it just appears. */
  animation?: 'fade' | 'slide_up' | 'pop';
}

/** A visual effect over part of the video (today: blur). */
export interface PlannedEffect {
  effect: EffectName;
  /** 1 to 100. */
  intensity: number;
  /** Timeline seconds. */
  start: number;
  end: number;
}

/** Music or a sound effect to add. The track is searched and downloaded when the creator applies the proposal. */
export interface PlannedAudio {
  kind: SoundKind;
  query: string;
  /** Timeline seconds. */
  start: number;
  /** 0.02 to 1, relative to full volume. */
  volume: number;
}

/** A simple graphic (accent bar, circle, star) over the picture for a time range: the building block of motion graphics. */
export interface PlannedShape {
  shape: (typeof SHAPES)[number];
  size: (typeof SHAPE_SIZES)[number];
  color: (typeof SHAPE_COLORS)[number];
  position: 'top' | 'middle' | 'bottom';
  /** Timeline seconds. */
  start: number;
  end: number;
  animation?: 'fade' | 'slide_in' | 'grow' | 'pop';
}

export interface PlannedEdit {
  shapes: PlannedShape[];
  clips: PlannedClip[];
  audio: PlannedAudio[];
  effects: PlannedEffect[];
  aspect: Aspect | null;
  /** Set only when the proposal changes the colour look; null means the look is removed. */
  look?: LookId | null;
  texts: PlannedText[];
  /** Plain-language line for each operation, in order. */
  lines: string[];
  seconds: number;
}

export type Checked<T> = ({ ok: true } & T) | { ok: false; error: string };

/* ----------------------------- helpers ----------------------------- */

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Seconds as m:ss.s, for the plain-language lines. */
export function formatSeconds(s: number): string {
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  const rest = (t - m * 60).toFixed(1).padStart(4, '0');
  return `${m}:${rest}`;
}

/** Removes control characters and collapses whitespace. Captions are plain text only. */
export function cleanText(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** FNV-1a over the parts of the edit a proposal depends on. Any change to the timeline changes the revision. */
export function snapshotRevision(s: EditSnapshot): string {
  const body = JSON.stringify({
    a: s.aspect,
    l: s.look ?? null,
    c: s.clips.map((c) => [c.id, round3(c.sourceDuration), round3(c.start), round3(c.end), round3(c.volume), round3(c.speed ?? 1)]),
    t: s.texts.map((t) => [t.text, round3(t.start), round3(t.end)]),
  });
  let h = 0x811c9dc5;
  for (let i = 0; i < body.length; i++) {
    h ^= body.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Checks an untrusted snapshot (it arrives from the browser) and returns a clean copy.
 * Used by the server before it builds a prompt, so nothing unexpected reaches the model.
 */
export function parseSnapshot(raw: unknown): Checked<{ snapshot: EditSnapshot }> {
  if (!isRecord(raw)) return { ok: false, error: 'The timeline description is missing.' };
  if (!Array.isArray(raw.clips) || raw.clips.length > MAX_CLIPS) return { ok: false, error: `The assistant works on up to ${MAX_CLIPS} clips at a time.` };
  const aspect = raw.aspect === null || raw.aspect === undefined ? null : ASPECTS.includes(raw.aspect as Aspect) ? (raw.aspect as Aspect) : undefined;
  if (aspect === undefined) return { ok: false, error: 'The timeline has an unsupported aspect ratio.' };
  const clips: SnapshotClip[] = [];
  const ids = new Set<string>();
  for (const c of raw.clips) {
    if (!isRecord(c) || typeof c.id !== 'string' || !/^[\w.:-]{1,80}$/.test(c.id) || ids.has(c.id)) return { ok: false, error: 'A clip in the timeline description is not valid.' };
    if (!isNum(c.sourceDuration) || !isNum(c.start) || !isNum(c.end) || !isNum(c.volume)) return { ok: false, error: 'A clip in the timeline description has an invalid time.' };
    if (c.start < 0 || c.end <= c.start || c.end > c.sourceDuration + EPS || c.sourceDuration > 86_400 || c.volume < 0 || c.volume > 100) return { ok: false, error: 'A clip in the timeline description is out of range.' };
    ids.add(c.id);
    const speed = isNum(c.speed) && c.speed >= MIN_SPEED && c.speed <= MAX_SPEED && round3(c.speed) !== 1 ? round3(c.speed) : undefined;
    clips.push({ id: c.id, sourceDuration: round3(c.sourceDuration), start: round3(c.start), end: round3(c.end), volume: round3(c.volume), ...(speed ? { speed } : {}) });
  }
  const textsRaw = Array.isArray(raw.texts) ? raw.texts.slice(0, MAX_EXISTING_TEXTS) : [];
  const texts: SnapshotText[] = [];
  for (const t of textsRaw) {
    if (!isRecord(t) || typeof t.text !== 'string' || !isNum(t.start) || !isNum(t.end) || t.start < 0 || t.end < t.start) continue;
    texts.push({ text: cleanText(t.text).slice(0, MAX_TEXT_CHARS), start: round3(t.start), end: round3(t.end) });
  }
  const look = isLookId(raw.look) ? raw.look : null;
  return { ok: true, snapshot: { aspect, clips, texts, complex: raw.complex === true, look } };
}

/* ----------------------------- simulation ----------------------------- */

interface Working {
  clips: PlannedClip[];
  aspect: Aspect | null;
  look?: LookId | null;
  texts: PlannedText[];
  shapes: PlannedShape[];
  audio: PlannedAudio[];
  effects: PlannedEffect[];
  lines: string[];
}

/** Length of a clip on the timeline: the source span divided by its speed. */
const clipLen = (c: SnapshotClip & { speed?: number }) => (c.end - c.start) / (c.speed ?? 1);
const length = (clips: Array<SnapshotClip & { speed?: number }>) => clips.reduce((n, c) => n + clipLen(c), 0);

function clipIndex(w: Working, id: unknown): number {
  return typeof id === 'string' ? w.clips.findIndex((c) => c.id === id) : -1;
}

/** "clip 2" for the plain-language lines: position in the order at the time of the operation. */
const label = (i: number) => `clip ${i + 1}`;

/** Removes a stretch of the timeline, splitting a clip when the stretch falls inside it. Too-small leftovers go too. */
function cutRange(clips: PlannedClip[], from: number, to: number): PlannedClip[] {
  const taken = new Set(clips.map((c) => c.id));
  const out: PlannedClip[] = [];
  let at = 0;
  for (const c of clips) {
    const speed = c.speed ?? 1;
    const start = at;
    const end = at + clipLen(c);
    at = end;
    if (to <= start + EPS || from >= end - EPS) { out.push(c); continue; }
    const headEnd = round3(c.start + Math.max(0, from - start) * speed);
    const tailStart = round3(c.start + (Math.min(end, to) - start) * speed);
    const head = from > start && headEnd - c.start >= MIN_CLIP_SECONDS;
    const tail = to < end && c.end - tailStart >= MIN_CLIP_SECONDS;
    if (head) out.push({ ...c, end: headEnd, fadeOut: undefined });
    if (tail) {
      let id = c.id;
      if (head) {
        let n = 2;
        while (taken.has(`${c.id}.${n}`)) n += 1;
        id = `${c.id}.${n}`;
        taken.add(id);
      }
      out.push({ ...c, id, start: tailStart, fadeIn: undefined });
    }
  }
  return out;
}

/**
 * Runs the operations against a copy of the snapshot. Nothing outside this function is mutated, so a rejected
 * proposal leaves the real timeline exactly as it was. Returns the planned edit or the first problem found.
 */
export function simulate(snapshot: EditSnapshot, operations: unknown): Checked<{ edit: PlannedEdit; operations: EditOperation[] }> {
  if (snapshot.complex) return { ok: false, error: 'This timeline has overlay clips or a custom frame size. The assistant only edits a single row of clips on a standard frame, so edit this one by hand.' };
  if (snapshot.clips.length === 0) return { ok: false, error: 'There are no clips on the timeline yet. Import a video first.' };
  if (!Array.isArray(operations)) return { ok: false, error: 'The proposal has no list of operations.' };
  if (operations.length > MAX_OPERATIONS) return { ok: false, error: `The proposal has more than ${MAX_OPERATIONS} operations.` };

  const w: Working = { clips: snapshot.clips.map((c) => ({ ...c, origin: c.id })), aspect: snapshot.aspect, texts: [], shapes: [], audio: [], effects: [], lines: [] };
  const clean: EditOperation[] = [];
  const bad = (i: number, why: string): { ok: false; error: string } => ({ ok: false, error: `Operation ${i + 1}: ${why}` });

  for (let i = 0; i < operations.length; i++) {
    const raw = operations[i];
    if (!isRecord(raw) || typeof raw.op !== 'string') return bad(i, 'it is not a valid operation.');
    switch (raw.op) {
      case 'trim_clip': {
        const k = clipIndex(w, raw.clipId);
        if (k < 0) return bad(i, 'it refers to a clip that is not on the timeline.');
        const c = w.clips[k];
        if (!isNum(raw.start) || !isNum(raw.end)) return bad(i, 'the trim times must be numbers.');
        if (raw.start < 0 || raw.end > c.sourceDuration + EPS) return bad(i, `the trim is outside the ${formatSeconds(c.sourceDuration)} the video has.`);
        if (raw.end - raw.start < MIN_CLIP_SECONDS) return bad(i, `a clip must stay at least ${MIN_CLIP_SECONDS} seconds long.`);
        const before = `${formatSeconds(c.start)}–${formatSeconds(c.end)}`;
        c.start = round3(raw.start);
        c.end = round3(Math.min(raw.end, c.sourceDuration));
        w.lines.push(`Trim ${label(k)} (${before} of the source) to ${formatSeconds(c.start)}–${formatSeconds(c.end)}.`);
        clean.push({ op: 'trim_clip', clipId: c.id, start: c.start, end: c.end });
        break;
      }
      case 'split_clip': {
        const k = clipIndex(w, raw.clipId);
        if (k < 0) return bad(i, 'it refers to a clip that is not on the timeline.');
        const c = w.clips[k];
        if (!isNum(raw.at)) return bad(i, 'the split time must be a number.');
        if (raw.at < c.start + MIN_CLIP_SECONDS || raw.at > c.end - MIN_CLIP_SECONDS) return bad(i, `the split point must be inside the clip, at least ${MIN_CLIP_SECONDS} seconds from either end.`);
        if (w.clips.length >= MAX_CLIPS) return bad(i, `the timeline would have more than ${MAX_CLIPS} clips.`);
        let n = 2;
        while (w.clips.some((x) => x.id === `${c.id}.${n}`)) n += 1;
        const second: PlannedClip = { ...c, id: `${c.id}.${n}`, start: round3(raw.at), origin: c.origin, fadeIn: undefined };
        const at = round3(raw.at);
        w.clips[k] = { ...c, end: at, fadeOut: undefined };
        w.clips.splice(k + 1, 0, second);
        w.lines.push(`Split ${label(k)} at ${formatSeconds(at)} of the source into two clips.`);
        clean.push({ op: 'split_clip', clipId: c.id, at });
        break;
      }
      case 'cut_range': {
        const total = length(w.clips);
        if (!isNum(raw.start) || !isNum(raw.end)) return bad(i, 'the times to cut must be numbers.');
        if (raw.start < 0 || raw.end <= raw.start || raw.start >= total - EPS || raw.end > total + 0.05) return bad(i, `the cut must be inside the ${formatSeconds(total)} edit and end after it starts.`);
        const from = round3(raw.start);
        const to = round3(Math.min(raw.end, total));
        const kept = cutRange(w.clips, from, to);
        if (kept.length === 0) return bad(i, 'it would remove the whole video.');
        if (kept.length > MAX_CLIPS) return bad(i, `the timeline would have more than ${MAX_CLIPS} clips.`);
        w.clips = kept;
        w.lines.push(`Cut out ${formatSeconds(from)} to ${formatSeconds(to)} of the edit.`);
        clean.push({ op: 'cut_range', start: from, end: to });
        break;
      }
      case 'remove_clip': {
        const k = clipIndex(w, raw.clipId);
        if (k < 0) return bad(i, 'it refers to a clip that is not on the timeline.');
        if (w.clips.length === 1) return bad(i, 'it would remove the last clip.');
        const [gone] = w.clips.splice(k, 1);
        w.lines.push(`Remove ${label(k)} (${formatSeconds(clipLen(gone))} long).`);
        clean.push({ op: 'remove_clip', clipId: gone.id });
        break;
      }
      case 'reorder_clips': {
        const order = raw.order;
        if (!Array.isArray(order) || order.length !== w.clips.length || order.some((x) => typeof x !== 'string')) return bad(i, 'the new order must list every clip exactly once.');
        const ids = order as string[];
        if (new Set(ids).size !== ids.length || ids.some((id) => !w.clips.some((c) => c.id === id))) return bad(i, 'the new order must list every clip exactly once.');
        const was = w.clips.map((c) => c.id);
        w.clips = ids.map((id) => w.clips.find((c) => c.id === id) as PlannedClip);
        w.lines.push(`Reorder the clips: ${ids.map((id) => `clip ${was.indexOf(id) + 1}`).join(', ')}.`);
        clean.push({ op: 'reorder_clips', order: ids });
        break;
      }
      case 'set_volume': {
        const k = clipIndex(w, raw.clipId);
        if (k < 0) return bad(i, 'it refers to a clip that is not on the timeline.');
        if (!isNum(raw.volume) || raw.volume < 0 || raw.volume > MAX_VOLUME) return bad(i, `the volume must be between 0 and ${MAX_VOLUME}.`);
        w.clips[k].volume = round3(raw.volume);
        w.lines.push(raw.volume === 0 ? `Mute ${label(k)}.` : `Set the volume of ${label(k)} to ${Math.round(raw.volume * 100)}%.`);
        clean.push({ op: 'set_volume', clipId: w.clips[k].id, volume: w.clips[k].volume });
        break;
      }
      case 'set_aspect': {
        if (!ASPECTS.includes(raw.aspect as Aspect)) return bad(i, 'that aspect ratio is not supported (use 9:16, 1:1 or 16:9).');
        w.aspect = raw.aspect as Aspect;
        w.lines.push(`Change the frame to ${raw.aspect}.`);
        clean.push({ op: 'set_aspect', aspect: w.aspect });
        break;
      }
      case 'set_look': {
        if (raw.look === 'none') {
          w.look = null;
          w.lines.push('Remove the colour look.');
          clean.push({ op: 'set_look', look: 'none' });
          break;
        }
        if (!isLookId(raw.look)) return bad(i, `that colour look is not supported (use ${LOOK_IDS.join(', ')} or none).`);
        w.look = raw.look;
        w.lines.push(`Apply the “${LOOKS[raw.look].name}” colour look to the whole video (${LOOKS[raw.look].description.toLowerCase()}).`);
        clean.push({ op: 'set_look', look: raw.look });
        break;
      }
      case 'zoom_clip': {
        const k = clipIndex(w, raw.clipId);
        if (k < 0) return bad(i, 'it refers to a clip that is not on the timeline.');
        if (!isNum(raw.scale) || raw.scale < MIN_ZOOM || raw.scale > MAX_ZOOM) return bad(i, `the zoom must be between ${MIN_ZOOM}x and ${MAX_ZOOM}x.`);
        w.clips[k].zoom = round3(raw.scale);
        w.lines.push(`Slowly zoom in on ${label(k)} to ${Math.round(raw.scale * 100)}% over the clip.`);
        clean.push({ op: 'zoom_clip', clipId: w.clips[k].id, scale: w.clips[k].zoom as number });
        break;
      }
      case 'fade_clip': {
        const k = clipIndex(w, raw.clipId);
        if (k < 0) return bad(i, 'it refers to a clip that is not on the timeline.');
        const fadeIn = raw.fadeIn === undefined ? 0 : raw.fadeIn;
        const fadeOut = raw.fadeOut === undefined ? 0 : raw.fadeOut;
        if (!isNum(fadeIn) || !isNum(fadeOut) || fadeIn < 0 || fadeOut < 0 || fadeIn > MAX_FADE_SECONDS || fadeOut > MAX_FADE_SECONDS) return bad(i, `a fade must be between 0 and ${MAX_FADE_SECONDS} seconds.`);
        if (fadeIn === 0 && fadeOut === 0) return bad(i, 'a fade needs a length.');
        const c = w.clips[k];
        if (fadeIn + fadeOut > c.end - c.start) return bad(i, 'the fades are longer than the clip.');
        c.fadeIn = round3(fadeIn);
        c.fadeOut = round3(fadeOut);
        const parts = [fadeIn > 0 ? `in over ${round3(fadeIn)} s` : '', fadeOut > 0 ? `out over ${round3(fadeOut)} s` : ''].filter(Boolean);
        w.lines.push(`Fade ${label(k)} ${parts.join(' and ')}.`);
        clean.push({ op: 'fade_clip', clipId: c.id, fadeIn: c.fadeIn, fadeOut: c.fadeOut });
        break;
      }
      case 'set_speed': {
        const k = clipIndex(w, raw.clipId);
        if (k < 0) return bad(i, 'it refers to a clip that is not on the timeline.');
        if (!isNum(raw.speed) || raw.speed < MIN_SPEED || raw.speed > MAX_SPEED) return bad(i, `the speed must be between ${MIN_SPEED}x and ${MAX_SPEED}x.`);
        const speed = round3(raw.speed);
        if (speed === 1) delete w.clips[k].speed; else w.clips[k].speed = speed;
        const c = w.clips[k];
        w.lines.push(speed === 1 ? `Play ${label(k)} at normal speed.` : `Play ${label(k)} at ${speed}x speed (${formatSeconds(clipLen(c))} on the timeline).`);
        clean.push({ op: 'set_speed', clipId: c.id, speed });
        break;
      }
      case 'add_effect': {
        if (!EFFECT_NAMES.includes(raw.effect as EffectName)) return bad(i, `the effect must be one of: ${EFFECT_NAMES.join(', ')}.`);
        const total = length(w.clips);
        const start = raw.start === undefined ? 0 : raw.start;
        const end = raw.end === undefined ? total : raw.end;
        if (!isNum(start) || !isNum(end) || start < 0 || end <= start || start >= total + EPS) return bad(i, `the effect must start inside the ${formatSeconds(total)} edit and end after it starts.`);
        const intensity = raw.intensity === undefined ? 15 : raw.intensity;
        if (!isNum(intensity) || intensity < 1 || intensity > 100) return bad(i, 'the effect intensity must be between 1 and 100.');
        if (w.effects.length >= MAX_NEW_EFFECTS) return bad(i, `at most ${MAX_NEW_EFFECTS} effects can be added at once.`);
        const planned: PlannedEffect = { effect: raw.effect as EffectName, intensity: round3(intensity), start: round3(start), end: round3(Math.min(end, total)) };
        w.effects.push(planned);
        w.lines.push(`Blur the picture (strength ${planned.intensity}) from ${formatSeconds(planned.start)} to ${formatSeconds(planned.end)}.`);
        clean.push({ op: 'add_effect', ...planned });
        break;
      }
      case 'add_audio': {
        if (!SOUND_KINDS.includes(raw.kind as SoundKind)) return bad(i, 'the sound must be "music" or "sfx".');
        const kind = raw.kind as SoundKind;
        const query = cleanSoundQuery(raw.query);
        if (!query) return bad(i, 'the sound needs 2 to 60 letters or numbers to search for, for example "calm lofi" or "whoosh".');
        const total = length(w.clips);
        const start = raw.start === undefined ? 0 : raw.start;
        if (!isNum(start) || start < 0 || start >= total + EPS) return bad(i, `the sound must start inside the ${formatSeconds(total)} edit.`);
        const volume = raw.volume === undefined ? (kind === 'music' ? 0.2 : 0.8) : raw.volume;
        if (!isNum(volume) || volume < 0.02 || volume > 1) return bad(i, 'the sound volume must be between 0.02 and 1.');
        if (w.audio.length >= MAX_NEW_AUDIO) return bad(i, `at most ${MAX_NEW_AUDIO} sounds can be added at once.`);
        const planned: PlannedAudio = { kind, query, start: round3(start), volume: round3(volume) };
        w.audio.push(planned);
        w.lines.push(`${kind === 'music' ? 'Add background music' : 'Add a sound effect'} (“${query}”, a free no-credit-needed sound found when you apply this) at ${formatSeconds(planned.start)}, volume ${Math.round(planned.volume * 100)}%.`);
        clean.push({ op: 'add_audio', ...planned });
        break;
      }
      case 'add_text': {
        if (typeof raw.text !== 'string') return bad(i, 'the caption text is missing.');
        const text = cleanText(raw.text);
        if (!text) return bad(i, 'the caption text is empty.');
        if (text.length > MAX_TEXT_CHARS) return bad(i, `the caption is longer than ${MAX_TEXT_CHARS} characters.`);
        if (!isNum(raw.start) || !isNum(raw.end)) return bad(i, 'the caption times must be numbers.');
        const total = length(w.clips);
        if (raw.start < 0 || raw.end <= raw.start || raw.start >= total + EPS) return bad(i, `the caption must start inside the ${formatSeconds(total)} edit and end after it starts.`);
        if (w.texts.length >= MAX_NEW_TEXTS) return bad(i, `at most ${MAX_NEW_TEXTS} captions can be added at once.`);
        const position = raw.position === undefined ? 'bottom' : raw.position;
        const size = raw.size === undefined ? 'medium' : raw.size;
        const color = raw.color === undefined ? 'white' : raw.color;
        if (!TEXT_POSITIONS.includes(position as never) || !TEXT_SIZES.includes(size as never) || !TEXT_COLORS.includes(color as never)) return bad(i, 'the caption style is not supported.');
        if (raw.box !== undefined && typeof raw.box !== 'boolean') return bad(i, 'the caption box setting must be true or false.');
        if (raw.animation !== undefined && !TEXT_ANIMATIONS.includes(raw.animation as never)) return bad(i, 'the text animation is not supported.');
        const animation = raw.animation === 'fade' || raw.animation === 'slide_up' || raw.animation === 'pop' ? raw.animation : undefined;
        const planned: PlannedText = { text, start: round3(raw.start), end: round3(Math.min(raw.end, total)), position: position as PlannedText['position'], size: size as PlannedText['size'], color: color as PlannedText['color'], box: raw.box === true, ...(animation ? { animation } : {}) };
        w.texts.push(planned);
        w.lines.push(`Add the caption “${text}” from ${formatSeconds(planned.start)} to ${formatSeconds(planned.end)} (${planned.position}${animation ? `, ${animation.replace('_', ' ')} animation` : ''}).`);
        clean.push({ op: 'add_text', ...planned });
        break;
      }
      case 'add_shape': {
        if (!SHAPES.includes(raw.shape as never) || !SHAPE_SIZES.includes(raw.size as never) || !SHAPE_COLORS.includes(raw.color as never)) return bad(i, 'the shape, size or colour is not supported.');
        const position = raw.position === undefined ? 'bottom' : raw.position;
        if (!TEXT_POSITIONS.includes(position as never)) return bad(i, 'the shape position is not supported.');
        if (raw.animation !== undefined && !SHAPE_ANIMATIONS.includes(raw.animation as never)) return bad(i, 'the shape animation is not supported.');
        if (!isNum(raw.start) || !isNum(raw.end)) return bad(i, 'the shape times must be numbers.');
        const total = length(w.clips);
        if (raw.start < 0 || raw.end <= raw.start || raw.start >= total + EPS) return bad(i, `the shape must start inside the ${formatSeconds(total)} edit and end after it starts.`);
        if (w.shapes.length >= MAX_NEW_SHAPES) return bad(i, `at most ${MAX_NEW_SHAPES} shapes can be added at once.`);
        const animation = raw.animation === 'fade' || raw.animation === 'slide_in' || raw.animation === 'grow' || raw.animation === 'pop' ? raw.animation : undefined;
        const planned: PlannedShape = { shape: raw.shape as PlannedShape['shape'], size: raw.size as PlannedShape['size'], color: raw.color as PlannedShape['color'], position: position as PlannedShape['position'], start: round3(raw.start), end: round3(Math.min(raw.end, total)), ...(animation ? { animation } : {}) };
        w.shapes.push(planned);
        w.lines.push(`Add ${planned.size === 'bar' ? 'an accent bar' : `a ${planned.size} ${planned.color} ${planned.shape}`} from ${formatSeconds(planned.start)} to ${formatSeconds(planned.end)} (${planned.position}${animation ? `, ${animation.replace('_', ' ')} animation` : ''}).`);
        clean.push({ op: 'add_shape', ...planned });
        break;
      }
      case 'add_transition': {
        const k = clipIndex(w, raw.clipId);
        if (k < 0) return bad(i, 'it refers to a clip that is not on the timeline.');
        if (k >= w.clips.length - 1) return bad(i, 'a transition needs a clip after it, and this is the last one.');
        if (!isNum(raw.seconds) || raw.seconds < MIN_TRANSITION_SECONDS || raw.seconds > MAX_TRANSITION_SECONDS) return bad(i, `a transition must be between ${MIN_TRANSITION_SECONDS} and ${MAX_TRANSITION_SECONDS} seconds.`);
        const half = round3(raw.seconds / 2);
        const a = w.clips[k];
        const b = w.clips[k + 1];
        if (clipLen(a) < half * 2 || clipLen(b) < half * 2) return bad(i, 'a clip next to the transition is too short for it.');
        a.fadeOut = half;
        b.fadeIn = half;
        w.lines.push(`Dip through black between ${label(k)} and ${label(k + 1)} (${round3(raw.seconds)} s).`);
        clean.push({ op: 'add_transition', clipId: a.id, seconds: round3(raw.seconds) });
        break;
      }
      default:
        return bad(i, `“${raw.op.slice(0, 40)}” is not an operation the Studio can do.`);
    }
  }

  for (const c of w.clips) {
    const len = clipLen(c);
    if (c.fadeIn !== undefined || c.fadeOut !== undefined) {
      const half = round3(len / 2);
      if (c.fadeIn !== undefined) c.fadeIn = Math.min(c.fadeIn, half);
      if (c.fadeOut !== undefined) c.fadeOut = Math.min(c.fadeOut, half);
    }
  }
  const seconds = length(w.clips);
  // A caption that falls after a later trim moved the end of the edit is clamped, or dropped if nothing is left of it.
  const shapes = w.shapes.filter((s) => s.start < seconds - EPS).map((s) => ({ ...s, end: Math.min(s.end, round3(seconds)) }));
  const texts = w.texts.filter((t) => t.start < seconds - EPS).map((t) => ({ ...t, end: Math.min(t.end, round3(seconds)) }));
  return { ok: true, operations: clean, edit: { clips: w.clips, audio: w.audio.filter((a) => a.start < seconds - EPS), effects: w.effects.filter((e) => e.start < seconds - EPS).map((e) => ({ ...e, end: Math.min(e.end, round3(seconds)) })), aspect: w.aspect, ...(w.look !== undefined ? { look: w.look } : {}), texts, shapes, lines: w.lines, seconds: round3(seconds) } };
}

/* ----------------------------- proposal ----------------------------- */

/**
 * Validates a proposal the model produced (or one held in the browser) against the CURRENT snapshot.
 * Anything unknown is rejected; extra fields are dropped; the revision must match the timeline.
 */
export function validateProposal(raw: unknown, snapshot: EditSnapshot): Checked<{ proposal: EditProposal; edit: PlannedEdit }> {
  if (!isRecord(raw)) return { ok: false, error: 'The proposal is not a JSON object.' };
  if (raw.version !== PROPOSAL_VERSION) return { ok: false, error: 'The proposal uses a format this version of Studio does not understand.' };
  const revision = snapshotRevision(snapshot);
  if (raw.revision !== revision) return { ok: false, error: 'The timeline changed after this proposal was made. Ask again so it is based on your current edit.' };
  if (typeof raw.summary !== 'string') return { ok: false, error: 'The proposal has no summary.' };
  const summary = cleanText(raw.summary);
  if (summary.length > 400) return { ok: false, error: 'The proposal summary is too long.' };
  let note: string | undefined;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== 'string') return { ok: false, error: 'The proposal note is not text.' };
    note = cleanText(raw.note).slice(0, 400) || undefined;
  }
  const sim = simulate(snapshot, raw.operations);
  if (!sim.ok) return sim;
  return { ok: true, proposal: { version: PROPOSAL_VERSION, revision, summary, operations: sim.operations, ...(note ? { note } : {}) }, edit: sim.edit };
}
