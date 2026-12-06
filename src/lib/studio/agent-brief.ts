/**
 * The note the Studio hands to the main PBOS Agent so it can write the caption and set up a post.
 * Pure. It describes the edit in plain words: length, shape, look, whether captions exist and whether any footage is
 * AI generated. It never contains file names, transcripts, frames or the text of captions, and the Agent page only
 * pre-fills its message box with it: the creator reads it and presses send.
 */
import { cleanText } from './edit-proposal';
import { LOOKS, isLookId, type LookId } from './looks';

export interface BriefInput {
  seconds: number;
  clips: number;
  aspect: '9:16' | '1:1' | '16:9' | null;
  look: LookId | null;
  captionCount: number;
  usesAiClip: boolean;
  /** What the creator wants the Agent to do, in plain words (from `detectAgentRequest`). Defaults to a caption and a draft post. */
  request?: string;
}

export const BRIEF_MAX = 600;

const SHAPE: Record<string, string> = { '9:16': 'vertical 9:16', '1:1': 'square', '16:9': 'wide 16:9' };

export function buildAgentBrief(i: BriefInput): string {
  const secs = Math.max(0, Math.round(i.seconds));
  const parts = [`${secs} second${secs === 1 ? '' : 's'}`, `${i.clips} clip${i.clips === 1 ? '' : 's'}`];
  if (i.aspect) parts.push(SHAPE[i.aspect] ?? i.aspect);
  if (i.look && isLookId(i.look)) parts.push(`${LOOKS[i.look].name.toLowerCase()} colour look`);
  parts.push(i.captionCount > 0 ? 'with on-screen captions' : 'no captions yet');
  const note = i.usesAiClip ? ' Some of it is AI generated, so mention that in the caption.' : '';
  const ask = i.request ? cleanText(i.request).slice(0, 240) : 'Write a caption and a few hashtags for it, and set up a private draft post for me to approve. Ask me which platform if you need to.';
  const text = `I just edited a video in the Studio (${parts.join(', ')}).${note} ${ask}`;
  return text.slice(0, BRIEF_MAX);
}

/** Reads the `ask` parameter back on the Agent page: plain text only, trimmed and capped. */
export function cleanAsk(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return '';
  return cleanText(raw).slice(0, BRIEF_MAX);
}
