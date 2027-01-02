/**
 * Several plain edits in one sentence ("make it vertical, cinematic and fade in and out"), done in the browser with no
 * AI provider, as ONE plan the creator accepts or discards. Pure. Every part must be understood, otherwise this returns
 * null and the request goes to the AI planner, so nothing is half done or guessed.
 */
import type { EditOperation, SnapshotClip } from './edit-proposal';
import { detectFade, detectLook, detectZoom } from './intents';
import { LOOKS } from './looks';
import { quickEdit } from './quick-edits';

export type ComboEdit = { summary: string; operations: EditOperation[] };

const SHORT_RECIPE = /^(?:please )?(?:make|turn) (?:it|this)(?: in ?to)? (?:a |an )?(?:youtube )?(?:short|tiktok)(?: ready)?[.!]?$/i;
const MAX_PARTS = 6;

export function splitSteps(text: string): string[] {
  return text
    .replace(/\bfad(e|es|ing) in and (fade )?out\b/gi, 'fade in+out')
    .replace(/\bblack and white\b/gi, 'black&white')
    .split(/\s*(?:,|;|\band then\b|\bthen\b|\band\b|\bplus\b|\balso\b)\s*/i)
    .map((p) => p.replace('in+out', 'in and out').trim())
    .filter(Boolean);
}

function fadeOps(clips: SnapshotClip[], fade: { fadeIn: boolean; fadeOut: boolean }): EditOperation[] {
  const first = clips[0].id;
  const last = clips[clips.length - 1].id;
  if (first === last) return [{ op: 'fade_clip', clipId: first, fadeIn: fade.fadeIn ? 0.5 : 0, fadeOut: fade.fadeOut ? 0.5 : 0 }];
  return [
    ...(fade.fadeIn ? [{ op: 'fade_clip', clipId: first, fadeIn: 0.5, fadeOut: 0 } as EditOperation] : []),
    ...(fade.fadeOut ? [{ op: 'fade_clip', clipId: last, fadeIn: 0, fadeOut: 0.5 } as EditOperation] : []),
  ];
}

/** One step, or null when it is not understood. */
function step(part: string, clips: SnapshotClip[]): ComboEdit | null {
  const fade = detectFade(part);
  if (fade) return { summary: 'fade', operations: fadeOps(clips, fade) };
  const zoom = detectZoom(part);
  if (zoom) return { summary: 'slow push-in', operations: clips.slice(0, 20).map((c) => ({ op: 'zoom_clip', clipId: c.id, scale: zoom }) as EditOperation) };
  const look = detectLook(part.replace('black&white', 'black and white'));
  if (look) return { summary: look === 'none' ? 'remove the colour look' : `${LOOKS[look].name} look`, operations: [{ op: 'set_look', look }] };
  // A bare "vertical" or "square" after a comma means the same as "make it vertical".
  const full = /^(vertical|square|wide|9:16|1:1|16:9)\b/i.test(part) ? `make it ${part}` : part;
  const quick = quickEdit(full, clips);
  return quick && quick.kind === 'edit' ? { summary: quick.summary.replace(/\.$/, ''), operations: quick.operations } : null;
}

export function comboEdit(text: string, clips: SnapshotClip[]): ComboEdit | null {
  if (clips.length === 0 || text.length > 160) return null;
  const parts = SHORT_RECIPE.test(text.trim()) ? ['make it vertical', 'vivid look', 'slow zoom in', 'fade in and out'] : splitSteps(text);
  if (parts.length < 2 || parts.length > MAX_PARTS) return null;
  const done: ComboEdit[] = [];
  for (const part of parts) {
    const one = step(part, clips);
    if (!one) return null;
    done.push(one);
  }
  const words = done.map((d) => d.summary.charAt(0).toLowerCase() + d.summary.slice(1));
  return { summary: `${done.length} changes: ${words.join('; ')}.`, operations: done.flatMap((d) => d.operations) };
}
