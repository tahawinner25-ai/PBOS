/**
 * Plain-keyword recognition for the few chat requests Studio can fulfil on its own, without any AI provider:
 * colour looks, silence removal and speech captions. Pure and tested. Anything else is left for the AI planner.
 */
import type { LookId } from './looks';

const LOOK_WORDS: Array<[LookId | 'none', RegExp]> = [
  ['none', /\b(no (colou?r )?(look|filter|grade)|remove (the |any )?(colou?r )?(look|filter|grade)|original colou?rs?|reset (the )?colou?rs?)\b/i],
  ['black_and_white', /\b(black (and|&|n) white|b ?& ?w|b ?\/ ?w|monochrome|gr[ae]y ?scale|noir)\b/i],
  ['cinematic', /\b(cinematic|cinema|movie look|film look|teal)\b/i],
  ['vintage', /\b(vintage|retro|old film|sepia|old school)\b/i],
  ['high_contrast', /\b(high[- ]contrast|contrasty|punchy contrast)\b/i],
  ['faded', /\b(faded|washed out|matte|muted)\b/i],
  ['vivid', /\b(vivid|vibrant|saturated|colou?rful|pop(py)?)\b/i],
  ['cool', /\b(cool(er)? (look|tone|tones|colou?rs?)|cold|icy|blue(ish)? tone)\b/i],
  ['warm', /\b(warm(er)?|golden|sunny|sunset)\b/i],
];

/** Which colour look a short message asks for, or null. "none" means remove the current look. */
export function detectLook(text: string): LookId | 'none' | null {
  for (const [id, re] of LOOK_WORDS) if (re.test(text)) return id;
  return null;
}

/** "remove the silences", "cut dead air", "delete the pauses". */
export function isSilenceRequest(text: string): boolean {
  return /\b(silen(ce|ces|t)|dead air|long pauses?|awkward pauses?|quiet parts?|gaps? in (the )?(audio|speech))\b/i.test(text) && /\b(remove|cut|delete|trim|get rid|take out|strip|skip)\b/i.test(text);
}

/** "add captions from the speech", "transcribe", "auto captions", "subtitles". Not "add a caption that says …". */
export function isSpeechCaptionRequest(text: string): boolean {
  if (/\b(says?|saying|reads?|reading|that says|with the (words|text))\b/i.test(text) && /["“”']/.test(text)) return false;
  return /\b(auto[- ]?(captions?|subtitles?)|subtitles?|transcri(be|bing|ption)|captions? (from|for) (the |my )?(speech|audio|voice|talking|video)|speech (to|into) (text|captions?)|add (the )?captions?\s*[.!]?$|caption (it|this|the video)|generate captions?)\b/i.test(text);
}

/** "balance the audio", "even out the volume", "normalize the sound". */
export function isBalanceRequest(text: string): boolean {
  return /\b(balance|level out|even out|normali[sz]e|equali[sz]e|match)\b/i.test(text) && /\b(audio|volume|sound|loudness|levels?)\b/i.test(text);
}

/** "add fades", "fade in", "fade it out". Null when the message is not about fades. */
export function detectFade(text: string): { fadeIn: boolean; fadeOut: boolean } | null {
  if (!/\bfad(e|es|ing)\b/i.test(text)) return null;
  const hasIn = /\bin\b/i.test(text);
  const hasOut = /\bout\b/i.test(text);
  const inOnly = hasIn && !hasOut;
  const outOnly = hasOut && !hasIn;
  return { fadeIn: !outOnly, fadeOut: !inOnly };
}

/** "slow zoom", "punch in", "add a push-in". Returns the end scale, or null when the message is not about zooming in. */
export function detectZoom(text: string): number | null {
  if (!/\b(zoom(ing)? in|slow zoom|zoom|punch[- ]?in|push[- ]?in|ken burns)\b/i.test(text)) return null;
  if (/\bzoom(ing)? out\b/i.test(text)) return null;
  if (/\b(subtle|slight|gentle|small)\b/i.test(text)) return 1.08;
  if (/\b(strong|big|dramatic|heavy|more)\b/i.test(text)) return 1.3;
  return 1.15;
}

/** "remove the ums", "cut filler words", "get rid of uhs". */
export function isFillerRequest(text: string): boolean {
  return /\b(filler|fillers|ums?|uhs?|erms?|hesitations?|verbal tics?)\b/i.test(text) && /\b(remove|cut|delete|trim|get rid|take out|strip|clean)\b/i.test(text);
}

/** "make it 30 seconds", "cut it down to 15s", "shorten to 1 minute". Returns seconds, or null. */
export function detectTargetDuration(text: string): number | null {
  if (!/\b(make|cut|trim|shorten|shrink|bring|get|fit|down|reduce)\b/i.test(text)) return null;
  const m = text.match(/\b(?:to|into|at|under|in|be)?\s*(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m)\b/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const seconds = /^m/i.test(m[2]) ? n * 60 : n;
  return seconds >= 1 && seconds <= 3600 ? seconds : null;
}

/** "generate a clip of a sunrise over the sea", "create an AI video of …". Returns the description, or null. */
export function detectGenerateRequest(text: string): string | null {
  const m = text.match(/\b(?:generate|create|make|produce)\s+(?:me\s+)?(?:an?\s+)?(?:ai\s+)?(?:\d+\s*(?:s|sec|seconds?)\s+)?(?:new\s+)?(?:(?:clip|video|footage|shot|b-?roll)\s+)+(?:of|showing|with|about|where)\s+(.{3,})$/i);
  return m ? m[1].trim() : null;
}
