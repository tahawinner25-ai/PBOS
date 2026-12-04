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
