/**
 * Quick edits the Studio chat can do on its own, with no AI provider: frame shape, mute and volume, cutting the first
 * or last seconds, removing or moving a clip, reversing the order, and adding a title, hook, outro or lower third.
 * Pure. It only reads the clip numbers and builds operations; every operation still goes through the normal
 * validation (`validateProposal`), and the creator still has to press Apply. No media, names or text leave the browser.
 */
import { cleanSoundQuery, type SoundKind } from './sounds';
import { cleanText, MAX_TEXT_CHARS, MAX_SPEED, MAX_VOLUME, MIN_CLIP_SECONDS, MIN_SPEED, type Aspect, type EditOperation, type SnapshotClip } from './edit-proposal';

export type QuickEdit =
  | { kind: 'edit'; summary: string; operations: EditOperation[]; note?: string }
  | { kind: 'reply'; text: string };

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const len = (c: SnapshotClip) => c.end - c.start;
const total = (clips: SnapshotClip[]) => clips.reduce((a, c) => a + len(c), 0);
const SECONDS = /(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)\b/i;

function seconds(text: string): number | null {
  const m = text.match(SECONDS);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return n > 0 && n <= 3600 ? n : null;
}

/** "clip 2" or "the second clip" → a zero-based index, or null. */
function clipNumber(text: string): number | null {
  const words = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  const a = text.match(/\bclip\s*(?:#|number|no\.?)?\s*(\d{1,2})\b/i);
  if (a) return parseInt(a[1], 10) - 1;
  const b = text.match(new RegExp(`\\b(${words.join('|')})\\s+clip\\b`, 'i'));
  if (b) return words.indexOf(b[1].toLowerCase());
  return null;
}

/* ------------------------------- speed ------------------------------- */

/** "slow motion", "2x speed", "speed up clip 2", "half speed", "normal speed". Null when the message is not about speed. */
export function detectSpeedRequest(text: string): { speed: number; clip: number | null } | null {
  const t = text.toLowerCase();
  let speed: number | null = null;
  const times = t.match(/\b(\d+(?:\.\d+)?)\s*(?:x|times)\b(?:\s*(?:speed|faster))?/);
  if (/\bnormal speed\b|\bregular speed\b|\bundo (?:the )?speed\b/.test(t)) speed = 1;
  else if (/\bhalf[- ]speed\b/.test(t)) speed = 0.5;
  else if (/\b(?:double|2x) speed\b|\btwice as fast\b/.test(t)) speed = 2;
  else if (times && /\b(speed|faster|fast|slower|slow)\b/.test(t)) {
    const n = parseFloat(times[1]);
    speed = /\b(slower|slow)\b/.test(t) && n > 1 ? 1 / n : n;
  } else if (/\b(slow motion|slow-?mo|slo-?mo)\b|\bslow (?:it|this|that|the (?:video|clip|clips)) down\b|\bslow down\b|\bmake (?:it|this) slower\b/.test(t)) speed = 0.5;
  else if (/\btime-?lapse\b|\bfast[- ]forward\b/.test(t)) speed = 3;
  else if (/\bspeed (?:it |this |the (?:video|clip|clips) )?up\b|\bmake (?:it|this) faster\b|\bfaster\b/.test(t)) speed = 1.5;
  if (speed === null) return null;
  return { speed: Math.round(speed * 1000) / 1000, clip: clipNumber(text) };
}

export function speedEdit(clips: SnapshotClip[], want: { speed: number; clip: number | null }): QuickEdit {
  if (want.speed < MIN_SPEED || want.speed > MAX_SPEED) return { kind: 'reply', text: `Speed can be set from ${MIN_SPEED}x to ${MAX_SPEED}x. Say, for example, "slow motion" (0.5x) or "2x speed".` };
  if (want.clip !== null && (want.clip < 0 || want.clip >= clips.length)) return { kind: 'reply', text: `There is no clip ${want.clip + 1}: the timeline has ${clips.length}.` };
  const targets = want.clip === null ? clips : [clips[want.clip]];
  const operations: EditOperation[] = targets.map((c) => ({ op: 'set_speed', clipId: c.id, speed: want.speed }));
  const what = want.speed === 1 ? 'Play at normal speed' : want.speed < 1 ? `Slow down to ${want.speed}x` : `Speed up to ${want.speed}x`;
  return { kind: 'edit', summary: `${what}: ${want.clip === null ? (clips.length === 1 ? 'the clip' : `all ${clips.length} clips`) : `clip ${want.clip + 1}`}. The video gets ${want.speed < 1 ? 'longer' : want.speed > 1 ? 'shorter' : 'its normal length'}; the voice keeps its pitch.`, operations };
}

/* ---------------------------- cut a part ---------------------------- */

const CLOCK = String.raw`(\d+(?::\d{1,2})?(?:\.\d+)?)\s*(?:s|secs?|seconds?)?`;
const asSeconds = (v: string) => (v.includes(':') ? Number(v.split(':')[0]) * 60 + Number(v.split(':')[1]) : Number(v));

/** "cut from 5 to 8 seconds", "remove 0:12-0:20", "delete between 3s and 6s". */
export function detectRangeCut(text: string): { start: number; end: number } | null {
  const m = text.toLowerCase().match(new RegExp(String.raw`^\s*(?:please\s+)?(?:cut|remove|delete|trim)(?:\s+out)?(?:\s+(?:the\s+)?(?:part|bit|section))?\s+(?:from\s+|between\s+)?${CLOCK}\s*(?:-|–|to|and|until)\s*${CLOCK}\s*[.!]?\s*$`));
  if (!m) return null;
  const start = asSeconds(m[1]);
  const end = asSeconds(m[2]);
  return end > start ? { start: round3(start), end: round3(end) } : null;
}

export function rangeCutEdit(clips: SnapshotClip[], want: { start: number; end: number }): QuickEdit {
  const t = clips.reduce((a, c) => a + len(c) / (c.speed ?? 1), 0);
  if (want.start >= t) return { kind: 'reply', text: `The video is only ${round3(t)} seconds long, so there is nothing at ${want.start} seconds.` };
  const end = round3(Math.min(want.end, t));
  if (want.start <= 0 && end >= t) return { kind: 'reply', text: 'That would remove the whole video, so nothing was changed.' };
  return { kind: 'edit', summary: `Cut out ${want.start} to ${end} seconds.`, operations: [{ op: 'cut_range', start: want.start, end }] };
}

/* ------------------------------- blur ------------------------------- */

/** "blur the video", "blur the first 3 seconds", "blur from 2 to 5 seconds". */
export function detectBlurRequest(text: string): { start: number; end: number | null } | null {
  const t = text.toLowerCase();
  if (!/\b(blur|blurry|defocus)\b/.test(t) || /\bbackground\b/.test(t)) return null;
  const range = t.match(/\bfrom\s+(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)?\s*(?:to|until|-)\s*(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)?\b/);
  if (range) return { start: parseFloat(range[1]), end: parseFloat(range[2]) };
  const first = t.match(/\bfirst\s+(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)\b/);
  if (first) return { start: 0, end: parseFloat(first[1]) };
  return { start: 0, end: null };
}

export function blurEdit(clips: SnapshotClip[], want: { start: number; end: number | null }): QuickEdit {
  const t = total(clips);
  const end = want.end === null ? t : Math.min(want.end, t);
  if (want.start >= t || end <= want.start) return { kind: 'reply', text: `The video is ${Math.round(t * 10) / 10} s long, so that blur range does not fit.` };
  return { kind: 'edit', summary: `Blur the whole picture from ${round3(want.start)} s to ${round3(end)} s. Blur is the only effect the Studio has; it softens everything in the frame, not just the background.`, operations: [{ op: 'add_effect', effect: 'blur', intensity: 15, start: want.start, end }] };
}

/* ------------------------------- music and sound effects ------------------------------- */

const SFX_WORDS = ['whoosh', 'swoosh', 'pop', 'click', 'ding', 'boom', 'explosion', 'applause', 'clap', 'laugh', 'laughter', 'camera', 'shutter', 'notification', 'transition', 'riser', 'impact', 'swish', 'bell', 'beep', 'record scratch', 'drum roll', 'cheer', 'whistle', 'glitch', 'typing', 'cash register', 'door', 'thunder', 'rain'];

/** "add music", "add calm lofi music", "add a whoosh sound at 3 seconds". Null when the message is not about sound. */
export function detectSoundRequest(text: string): { kind: SoundKind; query: string; start: number } | null {
  const t = text.toLowerCase().trim();
  if (!/\b(add|put|use|want|need|include|insert|play|give me)\b/.test(t) && !/\b(background music|soundtrack|sound effect|sfx)\b/.test(t)) return null;
  const at = t.match(/\bat\s+(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)?\b/);
  const start = at ? Math.min(parseFloat(at[1]), 3600) : 0;
  if (/\b(sound effect|sfx|sound)\b/.test(t) || SFX_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(t))) {
    if (/\bmusic\b|\bsoundtrack\b|\bsong\b/.test(t) && !/\bsound effect|sfx\b/.test(t)) return musicRequest(t, start);
    const named = SFX_WORDS.find((w) => new RegExp(`\\b${w}\\b`).test(t));
    const m = t.match(/\b(?:add|put|use|insert|play|give me)\s+(?:a|an|the|some)?\s*([a-z' -]{2,40}?)\s+(?:sound effect|sound|sfx)\b/);
    const query = cleanSoundQuery(named ?? m?.[1] ?? '');
    return query ? { kind: 'sfx', query, start } : null;
  }
  if (/\b(music|soundtrack|song|beat|lofi|lo-fi)\b/.test(t)) return musicRequest(t, start);
  return null;
}

function musicRequest(t: string, start: number): { kind: SoundKind; query: string; start: number } | null {
  const m = t.match(/\b(?:add|put|use|want|need|include|insert|play|give me)\s+(?:some|a|an|the)?\s*([a-z' -]{0,40}?)\s*(?:background music|music|soundtrack|song|beat)\b/);
  const style = (m?.[1] ?? '').replace(/\b(background|nice|good|some)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const query = cleanSoundQuery(style ? `${style} music` : 'background music instrumental');
  return query ? { kind: 'music', query, start } : null;
}

export function soundEdit(clips: SnapshotClip[], want: { kind: SoundKind; query: string; start: number }): QuickEdit {
  const t = total(clips);
  if (want.start >= t) return { kind: 'reply', text: `The video is ${Math.round(t * 10) / 10} s long, so a sound cannot start at ${want.start} s.` };
  const volume = want.kind === 'music' ? 0.2 : 0.8;
  return {
    kind: 'edit',
    summary: `${want.kind === 'music' ? 'Add background music' : 'Add a sound effect'} for “${want.query}” at ${want.start} s, volume ${Math.round(volume * 100)}%. PBOS searches a free library of CC0 / public-domain sounds (no credit needed) when you press Apply; only these search words are sent.`,
    operations: [{ op: 'add_audio', kind: want.kind, query: want.query, start: want.start, volume }],
  };
}

/* ------------------------------- questions about the timeline ------------------------------- */

/** "how long is my video", "how many clips". Answered from the timeline itself: no AI call, nothing changes. */
export function detectInfoRequest(text: string): 'length' | 'count' | null {
  if (/\bhow\s+(long|many\s+(?:seconds|minutes))\b/i.test(text) && /\b(video|edit|timeline|it|this|total|now|so far)\b/i.test(text)) return 'length';
  if (/\bhow\s+many\s+clips?\b/i.test(text)) return 'count';
  return null;
}

export function infoReply(clips: SnapshotClip[], kind: 'length' | 'count'): QuickEdit {
  const t = total(clips);
  const mins = Math.floor(t / 60);
  const length = mins > 0 ? `${mins} min ${Math.round(t - mins * 60)} s` : `${round3(Math.round(t * 10) / 10)} s`;
  if (kind === 'count') return { kind: 'reply', text: `There ${clips.length === 1 ? 'is 1 clip' : `are ${clips.length} clips`} on the timeline, ${length} in total.` };
  const per = clips.length > 1 ? ` (${clips.map((c, i) => `clip ${i + 1}: ${round3(Math.round(len(c) * 10) / 10)} s`).join(', ')})` : '';
  return { kind: 'reply', text: `The video is ${length} long${per}. Instagram Reels and YouTube Shorts work best at 60 seconds or less.` };
}

/* ------------------------------- frame shape ------------------------------- */

export function detectAspectRequest(text: string): Aspect | null {
  const shape = text.match(/\b(vertical|portrait|9\s*[:x/]\s*16|square|1\s*[:x/]\s*1|landscape|horizontal|widescreen|wide|16\s*[:x/]\s*9)\b/i);
  if (!shape) return null;
  const hasVerb = /\b(make|turn|change|set|convert|switch|crop|resize|reframe|put|use)\b/i.test(text) || /\b(aspect|ratio|format|orientation|frame|shape)\b/i.test(text);
  if (!hasVerb && text.trim().split(/\s+/).length > 3) return null;
  // "make a wide shot" or "wide angle" is not a frame change.
  if (/\bwide\s+(shot|angle|lens)\b/i.test(text)) return null;
  const w = shape[1].toLowerCase().replace(/\s+/g, '');
  if (/^(vertical|portrait|9[:x/]16)$/.test(w)) return '9:16';
  if (/^(square|1[:x/]1)$/.test(w)) return '1:1';
  return '16:9';
}

/* ------------------------------- volume ------------------------------- */

export function detectVolumeRequest(text: string): { volume: number; clip: number | null } | null {
  const clip = clipNumber(text);
  if (/\b(mute|muted|no sound|without (any )?(sound|audio)|remove (the )?audio|silence (the )?(audio|sound))\b/i.test(text) && !/\bunmute\b/i.test(text)) return { volume: 0, clip };
  if (/\bunmute\b/i.test(text)) return { volume: 1, clip };
  if (!/\b(volume|audio|sound|loud|quiet)\b/i.test(text)) return null;
  const pct = text.match(/\b(\d{1,3})\s*%/);
  if (pct) return { volume: Math.min(MAX_VOLUME, parseInt(pct[1], 10) / 100), clip };
  if (/\b(down|lower|quieter|softer|reduce|decrease|less)\b/i.test(text)) return { volume: 0.5, clip };
  if (/\b(up|louder|boost|raise|increase|higher|more)\b/i.test(text)) return { volume: 1.5, clip };
  return null;
}

export function volumeEdit(clips: SnapshotClip[], want: { volume: number; clip: number | null }): QuickEdit {
  if (want.clip !== null && (want.clip < 0 || want.clip >= clips.length)) return { kind: 'reply', text: `There is no clip ${want.clip + 1}: the timeline has ${clips.length}.` };
  const targets = want.clip === null ? clips : [clips[want.clip]];
  const operations: EditOperation[] = targets.map((c) => ({ op: 'set_volume', clipId: c.id, volume: want.volume }));
  const what = want.volume === 0 ? 'Mute' : `Set the volume to ${Math.round(want.volume * 100)}% on`;
  return { kind: 'edit', summary: `${what} ${want.clip === null ? (clips.length === 1 ? 'the clip' : `all ${clips.length} clips`) : `clip ${want.clip + 1}`}.`, operations };
}

/* ------------------------------- cutting the edges ------------------------------- */

/** "cut the first 3 seconds", "trim the last 2s", "keep only the first 10 seconds". */
export function detectEdgeCut(text: string): { side: 'start' | 'end'; seconds: number; keep: boolean } | null {
  const n = seconds(text);
  if (n === null) return null;
  const first = /\b(first|opening|beginning|start of)\b/i.test(text);
  const last = /\b(last|final|ending|end of)\b/i.test(text);
  if (first === last) return null;
  const keep = /\b(keep|only|just)\b/i.test(text) && !/\b(cut|trim|remove|delete|drop|lose|get rid)\b/i.test(text.replace(/\bkeep\b/i, ''));
  if (!keep && !/\b(cut|trim|remove|delete|drop|lose|get rid|take off|chop)\b/i.test(text)) return null;
  return { side: first ? 'start' : 'end', seconds: n, keep };
}

/** Removes `amount` seconds from the front or the back of the whole edit: whole clips first, then a trim. */
export function cutEdges(clips: SnapshotClip[], side: 'start' | 'end', amount: number): { operations: EditOperation[]; removed: number } | { error: string } {
  const all = total(clips);
  if (amount >= all - MIN_CLIP_SECONDS) return { error: `That would cut the whole video (it is ${round3(all)} seconds long).` };
  const order = side === 'start' ? clips.slice() : clips.slice().reverse();
  const operations: EditOperation[] = [];
  let left = amount;
  for (const c of order) {
    if (left <= 0.0005) break;
    const l = len(c);
    if (l <= left + 0.0005) {
      operations.push({ op: 'remove_clip', clipId: c.id });
      left -= l;
    } else {
      const start = side === 'start' ? round3(c.start + left) : c.start;
      const end = side === 'end' ? round3(c.end - left) : c.end;
      operations.push({ op: 'trim_clip', clipId: c.id, start, end });
      left = 0;
    }
  }
  return { operations, removed: round3(amount) };
}

export function edgeCutEdit(clips: SnapshotClip[], want: { side: 'start' | 'end'; seconds: number; keep: boolean }): QuickEdit {
  const all = total(clips);
  const amount = want.keep ? all - want.seconds : want.seconds;
  if (want.keep && amount <= 0.05) return { kind: 'reply', text: `The video is only ${round3(all)} seconds long, so there is nothing to cut to keep ${want.seconds}.` };
  const res = cutEdges(clips, want.side, amount);
  if ('error' in res) return { kind: 'reply', text: res.error };
  const what = want.keep ? `Keep only the ${want.side === 'start' ? 'first' : 'last'} ${want.seconds} seconds` : `Cut the ${want.side === 'start' ? 'first' : 'last'} ${want.seconds} seconds`;
  return { kind: 'edit', summary: `${what} (${round3(all)} s down to ${round3(all - res.removed)} s).`, operations: res.operations };
}

/* ------------------------------- removing and moving clips ------------------------------- */

export function isReverseRequest(text: string): boolean {
  return /\b(reverse|flip)\b/i.test(text) && /\b(order|clips|sequence|timeline)\b/i.test(text);
}

/** "remove clip 2", "delete the third clip". */
export function detectRemoveClip(text: string): number | null {
  if (!/\b(remove|delete|drop|cut|get rid of|take out)\b/i.test(text)) return null;
  if (/\b(first|last|opening|final|ending)\b[^.]*\b\d+(\.\d+)?\s*(s|secs?|seconds?)\b/i.test(text)) return null;
  return clipNumber(text);
}

/** "move clip 3 to the start", "put the second clip last". */
export function detectMoveClip(text: string): { clip: number; to: 'start' | 'end' } | null {
  if (!/\b(move|put|send|bring|place)\b/i.test(text)) return null;
  const clip = clipNumber(text);
  if (clip === null) return null;
  if (/\b(start|beginning|front|first|top|open(ing)?)\b/i.test(text.replace(/\b(first|second|third|fourth|fifth) clip\b/i, ''))) return { clip, to: 'start' };
  if (/\b(end|back|last|finish|final|close|closing)\b/i.test(text)) return { clip, to: 'end' };
  return null;
}

export function clipOrderEdit(clips: SnapshotClip[], want: { reverse: true } | { remove: number } | { move: { clip: number; to: 'start' | 'end' } }): QuickEdit {
  if ('reverse' in want) {
    if (clips.length < 2) return { kind: 'reply', text: 'There is only one clip, so there is no order to reverse.' };
    return { kind: 'edit', summary: 'Reverse the order of the clips.', operations: [{ op: 'reorder_clips', order: clips.map((c) => c.id).reverse() }] };
  }
  if ('remove' in want) {
    if (want.remove < 0 || want.remove >= clips.length) return { kind: 'reply', text: `There is no clip ${want.remove + 1}: the timeline has ${clips.length}.` };
    if (clips.length === 1) return { kind: 'reply', text: 'That is the only clip, so removing it would leave an empty timeline.' };
    return { kind: 'edit', summary: `Remove clip ${want.remove + 1}.`, operations: [{ op: 'remove_clip', clipId: clips[want.remove].id }] };
  }
  const { clip, to } = want.move;
  if (clip < 0 || clip >= clips.length) return { kind: 'reply', text: `There is no clip ${clip + 1}: the timeline has ${clips.length}.` };
  const ids = clips.map((c) => c.id);
  const [id] = ids.splice(clip, 1);
  if (to === 'start') ids.unshift(id); else ids.push(id);
  if (ids.every((x, i) => x === clips[i].id)) return { kind: 'reply', text: `Clip ${clip + 1} is already ${to === 'start' ? 'first' : 'last'}.` };
  return { kind: 'edit', summary: `Move clip ${clip + 1} to the ${to === 'start' ? 'start' : 'end'}.`, operations: [{ op: 'reorder_clips', order: ids }] };
}

/* ------------------------------- titles and text ------------------------------- */

export type TextKind = 'title' | 'hook' | 'outro' | 'lower_third' | 'watermark';

/**
 * "add a title saying Summer in Lisbon", `add an outro "Follow for more"`, "add a hook: wait for it".
 * The text must be given (in quotes, or after saying / that says / reading / a colon); the Studio never invents it.
 */
export function detectTextRequest(text: string): { kind: TextKind; text: string } | { kind: TextKind; text: null } | null {
  const k = text.match(/\b(title|heading|headline|hook|intro text|outro|end card|call to action|cta|lower[- ]third|name tag|watermark)\b/i);
  if (!k || !/\b(add|put|insert|write|create|show|give|want|make)\b/i.test(text)) return null;
  const word = k[1].toLowerCase();
  const kind: TextKind = /^(title|heading|headline)$/.test(word) ? 'title' : word === 'hook' || word === 'intro text' ? 'hook' : /^(outro|end card|call to action|cta)$/.test(word) ? 'outro' : /lower|name tag/.test(word) ? 'lower_third' : 'watermark';
  const quoted = text.match(/["“”‘’']([^"“”‘’']{1,200})["“”‘’']/);
  const said = text.match(/\b(?:saying|that says|which says|says|reading|that reads|with the (?:words|text)|:)\s*(.{1,200})$/i);
  const raw = quoted ? quoted[1] : said ? said[1] : '';
  const clean = cleanText(raw).replace(/^["“”‘’']|["“”‘’']$/g, '').slice(0, MAX_TEXT_CHARS);
  return { kind, text: clean || null };
}

const TEXT_PLAN: Record<TextKind, { label: string; position: 'top' | 'middle' | 'bottom'; size: 'small' | 'medium' | 'large'; color: 'white' | 'yellow' | 'black'; box: boolean }> = {
  title: { label: 'title', position: 'middle', size: 'large', color: 'white', box: true },
  hook: { label: 'hook', position: 'top', size: 'large', color: 'yellow', box: true },
  outro: { label: 'closing text', position: 'bottom', size: 'large', color: 'yellow', box: true },
  lower_third: { label: 'lower third', position: 'bottom', size: 'small', color: 'white', box: true },
  watermark: { label: 'watermark', position: 'bottom', size: 'small', color: 'white', box: false },
};

export function textEdit(clips: SnapshotClip[], want: { kind: TextKind; text: string | null }): QuickEdit {
  const plan = TEXT_PLAN[want.kind];
  if (!want.text) return { kind: 'reply', text: `Tell me the words for the ${plan.label} and I will place it, for example: add a ${plan.label} saying “Summer in Lisbon”. I never make up the text.` };
  const all = total(clips);
  let start = 0;
  let end = Math.min(3, all);
  if (want.kind === 'hook') end = Math.min(2.5, all);
  if (want.kind === 'outro') { end = all; start = Math.max(0, all - 3); }
  if (want.kind === 'lower_third') { start = Math.min(0.5, Math.max(0, all - 1)); end = Math.min(start + 4, all); }
  if (want.kind === 'watermark') { start = 0; end = all; }
  if (end - start < 0.2) return { kind: 'reply', text: 'The video is too short to place that text.' };
  const timing = want.kind === 'watermark' ? 'for the whole video' : `from ${round3(start)} s to ${round3(end)} s`;
  return {
    kind: 'edit',
    summary: `Add the ${plan.label} “${want.text}” ${timing}.`,
    operations: [{ op: 'add_text', text: want.text, start: round3(start), end: round3(end), position: plan.position, size: plan.size, color: plan.color, box: plan.box }],
  };
}

/* ------------------------------- entry point ------------------------------- */

/**
 * Decides whether a message is one of the quick edits above. Returns null when it is not, so the caller can go on to
 * the AI planner. `clips` is the current main row (empty means the caller should ask for footage first).
 */
export function quickEdit(text: string, clips: SnapshotClip[]): QuickEdit | null {
  const range = detectRangeCut(text);
  if (range) return rangeCutEdit(clips, range);
  if (clips.length === 0) return null;
  const words = text.trim().split(/\s+/).length;
  if (words > 18) return null; // long, free-form requests belong to the AI planner

  const info = detectInfoRequest(text);
  if (info) return infoReply(clips, info);

  const blur = detectBlurRequest(text);
  if (blur) return blurEdit(clips, blur);

  const sound = detectSoundRequest(text);
  if (sound) return soundEdit(clips, sound);

  const textReq = detectTextRequest(text);
  if (textReq) return textEdit(clips, textReq);

  if (isReverseRequest(text)) return clipOrderEdit(clips, { reverse: true });
  const move = detectMoveClip(text);
  if (move) return clipOrderEdit(clips, { move });
  const remove = detectRemoveClip(text);
  if (remove !== null) return clipOrderEdit(clips, { remove });

  const edge = detectEdgeCut(text);
  if (edge) return edgeCutEdit(clips, edge);

  const aspect = detectAspectRequest(text);
  if (aspect) return { kind: 'edit', summary: `Change the frame to ${aspect}.`, operations: [{ op: 'set_aspect', aspect }] };

  const vol = detectVolumeRequest(text);
  if (vol) return volumeEdit(clips, vol);

  const speed = detectSpeedRequest(text);
  if (speed) return speedEdit(clips, speed);
  return null;
}

/**
 * True when a request asks for several things or is long enough that the one-step shortcuts (which each match a single
 * phrase) would answer only part of it or hijack it with a canned reply. Such requests go to the AI planner when it is available.
 */
export function isCompoundRequest(text: string): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words > 9) return true;
  return /,|;|\b(and then|then|also|plus|as well|with a|with an)\b/i.test(text) || /\b\w+\b.*\band\b.*\b(add|make|cut|trim|remove|put|give|use|set)\b/i.test(text);
}

/** A shortcut answered "tell me the words": the AI planner can suggest wording instead, so that reply is not final when the AI is ready. */
export function asksForWording(q: QuickEdit): boolean {
  return q.kind === 'reply' && /^Tell me the words\b/.test(q.text);
}
