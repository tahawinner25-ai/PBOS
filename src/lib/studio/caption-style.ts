/**
 * Looks for speech captions, picked from plain words in the request ("yellow captions", "one word at a time",
 * "captions at the top"). Everything comes from fixed tables, never from the request text itself.
 */
export type CaptionStyleId = 'clean' | 'bold' | 'yellow' | 'boxed';

export interface CaptionStyle {
  color?: string;
  fontSize?: number;
  fontWeight?: 'bold';
  background?: { enabled: boolean; color: string };
  placement?: { verticalAlign: 'top' | 'middle' | 'bottom' };
}

export const CAPTION_STYLES: Record<CaptionStyleId, { name: string; style: CaptionStyle }> = {
  clean: { name: 'clean white', style: {} },
  bold: { name: 'big bold white', style: { color: '#ffffff', fontSize: 7, fontWeight: 'bold' } },
  yellow: { name: 'bold yellow', style: { color: '#ffd60a', fontSize: 7, fontWeight: 'bold' } },
  boxed: { name: 'white on a dark box', style: { color: '#ffffff', fontWeight: 'bold', background: { enabled: true, color: '#000000' } } },
};

export interface CaptionPrefs {
  style: CaptionStyleId;
  position: 'top' | 'middle' | 'bottom';
  /** Words shown at a time, 1 to 6. Null keeps the editor's default. */
  words: number | null;
}

export const DEFAULT_CAPTION_PREFS: CaptionPrefs = { style: 'clean', position: 'bottom', words: null };

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

export function detectCaptionPrefs(text: string): CaptionPrefs {
  let style: CaptionStyleId = 'clean';
  if (/\b(yellow)\b/i.test(text)) style = 'yellow';
  else if (/\b(box|boxed|background|dark box)\b/i.test(text)) style = 'boxed';
  else if (/\b(bold|big|large|huge|tiktok|viral)\b/i.test(text)) style = 'bold';
  const position = /\b(top)\b/i.test(text) ? 'top' : /\b(middle|centre|center)\b/i.test(text) ? 'middle' : 'bottom';
  const m = /\b(\d|one|two|three|four|five|six)\s+words?\b/i.exec(text);
  const n = m ? (NUMBER_WORDS[m[1].toLowerCase()] ?? Number(m[1])) : /\bword (by|per) word\b/i.test(text) ? 1 : null;
  return { style, position, words: n && n >= 1 && n <= 6 ? n : null };
}

/** The per-caption style the editor understands. */
export function captionStyleFor(prefs: CaptionPrefs): CaptionStyle {
  return { ...CAPTION_STYLES[prefs.style].style, placement: { verticalAlign: prefs.position } };
}

export function describeCaptionPrefs(prefs: CaptionPrefs): string {
  const where = prefs.position === 'bottom' ? '' : `, at the ${prefs.position}`;
  const words = prefs.words ? `, ${prefs.words} word${prefs.words === 1 ? '' : 's'} at a time` : '';
  return `${CAPTION_STYLES[prefs.style].name}${where}${words}`;
}
