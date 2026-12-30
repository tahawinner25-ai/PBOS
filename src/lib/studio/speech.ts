/**
 * What is said in the video, as short timed lines the Studio's AI planner can cut by. Used ONLY when the creator has
 * switched on "Let the AI read what is said": the words are made in their browser and then sent as text.
 * Pure. No audio, frames or file names are involved.
 */
import { cleanText, type SnapshotClip } from './edit-proposal';

export const MAX_SPEECH_LINES = 240;
export const MAX_SPEECH_CHARS = 9000;
const MAX_LINE_CHARS = 160;
const MAX_LINE_WORDS = 12;
const PAUSE_SECONDS = 0.6;

export interface SpokenWord { text: string; start: number; end: number }

/** `from` and `to` are seconds inside the source video of `clipId`; `at` is where the line starts on the timeline. */
export interface SpeechLine { clipId: string; from: number; to: number; at: number; text: string }

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Groups timeline-timed words into phrases and maps each to its clip's source time, so trims and splits can be exact. */
export function speechLines(words: SpokenWord[], clips: SnapshotClip[]): SpeechLine[] {
  const spans: Array<{ clip: SnapshotClip; from: number; to: number }> = [];
  let at = 0;
  for (const clip of clips) {
    const length = (clip.end - clip.start) / (clip.speed ?? 1);
    spans.push({ clip, from: at, to: at + length });
    at += length;
  }
  const lines: SpeechLine[] = [];
  let current: { span: (typeof spans)[number]; words: SpokenWord[] } | null = null;
  const flush = () => {
    if (!current) return;
    const { span, words: group } = current;
    current = null;
    const text = cleanText(group.map((w) => w.text).join(' ')).slice(0, MAX_LINE_CHARS);
    if (!text) return;
    const source = (t: number) => round2(Math.min(span.clip.end, Math.max(span.clip.start, span.clip.start + (t - span.from) * (span.clip.speed ?? 1))));
    lines.push({ clipId: span.clip.id, from: source(group[0].start), to: source(group[group.length - 1].end), at: round2(group[0].start), text });
  };
  for (const word of words) {
    if (!Number.isFinite(word.start) || !Number.isFinite(word.end) || !word.text?.trim()) continue;
    const middle = (word.start + word.end) / 2;
    const span = spans.find((s) => middle >= s.from && middle < s.to);
    if (!span) continue;
    if (current && (current.span !== span || word.start - current.words[current.words.length - 1].end > PAUSE_SECONDS)) flush();
    current ??= { span, words: [] };
    current.words.push(word);
    if (current.words.length >= MAX_LINE_WORDS || /[.!?…]["”')]?$/.test(word.text.trim())) flush();
  }
  flush();
  return limitSpeech(lines);
}

/** Keeps the request small: whole lines from the start, up to the line and character limits. */
function limitSpeech(lines: SpeechLine[]): SpeechLine[] {
  const kept: SpeechLine[] = [];
  let chars = 0;
  for (const line of lines.slice(0, MAX_SPEECH_LINES)) {
    chars += line.text.length;
    if (chars > MAX_SPEECH_CHARS) break;
    kept.push(line);
  }
  return kept;
}

/** Checks lines that arrived from the browser. Anything that does not point into a real clip is dropped. */
export function parseSpeech(raw: unknown, clips: SnapshotClip[]): SpeechLine[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map(clips.map((c) => [c.id, c]));
  const lines: SpeechLine[] = [];
  for (const item of raw.slice(0, MAX_SPEECH_LINES)) {
    if (!item || typeof item !== 'object') continue;
    const { clipId, from, to, at, text } = item as Record<string, unknown>;
    const clip = typeof clipId === 'string' ? byId.get(clipId) : undefined;
    if (!clip || typeof text !== 'string') continue;
    if (typeof from !== 'number' || typeof to !== 'number' || typeof at !== 'number') continue;
    if (![from, to, at].every(Number.isFinite) || from < 0 || at < 0 || to < from || to > clip.sourceDuration + 0.1) continue;
    const words = cleanText(text).replace(/"""/g, '"').slice(0, MAX_LINE_CHARS);
    if (words) lines.push({ clipId: clip.id, from: round2(from), to: round2(to), at: round2(at), text: words });
  }
  return limitSpeech(lines);
}
