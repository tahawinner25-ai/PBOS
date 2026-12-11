/**
 * Image style presets and the description booster's output check. Pure: no network, no media. A style only ADDS
 * plain direction words to what the creator wrote and suggests a shape; it never replaces their description.
 */
import { IMAGE_PROMPT_MAX, type Aspect } from './openai';

export type StyleId = 'none' | 'thumbnail' | 'instagram' | 'story' | 'product' | 'cinematic' | 'illustration' | 'minimal';

export const IMAGE_STYLES: Record<StyleId, { label: string; aspect: Aspect | null; add: string }> = {
  none: { label: 'No preset', aspect: null, add: '' },
  thumbnail: { label: 'YouTube thumbnail', aspect: 'landscape', add: 'bold high-contrast composition, one clear subject, expressive, bright saturated colors, clean uncluttered background, readable at small size' },
  instagram: { label: 'Instagram post', aspect: 'square', add: 'polished social-media photo look, balanced composition, soft natural light, cohesive color palette' },
  story: { label: 'Story or cover', aspect: 'portrait', add: 'vertical composition with open space at the top and bottom, strong focal subject in the middle, clean background' },
  product: { label: 'Product shot', aspect: 'square', add: 'studio product photography, softbox lighting, seamless backdrop, sharp focus, subtle shadow, premium feel' },
  cinematic: { label: 'Cinematic', aspect: 'landscape', add: 'cinematic still, dramatic lighting, shallow depth of field, film grain, moody color grade' },
  illustration: { label: 'Illustration', aspect: 'square', add: 'clean modern digital illustration, flat shapes, limited color palette, crisp edges' },
  minimal: { label: 'Minimal', aspect: 'square', add: 'minimalist composition, lots of negative space, muted palette, simple shapes' },
};

export const STYLE_IDS = Object.keys(IMAGE_STYLES) as StyleId[];
export const isStyleId = (v: unknown): v is StyleId => typeof v === 'string' && v in IMAGE_STYLES;

/** Models render written text badly and logos are not ours to make, so every request says so. */
const ALWAYS = 'no text, no letters, no logos, no watermarks';

/** The creator's description plus the style direction, never longer than the prompt limit. */
export function styledPrompt(prompt: string, style: StyleId): string {
  const base = prompt.trim();
  const add = IMAGE_STYLES[style]?.add ?? '';
  const tail = [add, ALWAYS].filter(Boolean).join(', ');
  const full = `${base}. Style: ${tail}.`;
  if (full.length <= IMAGE_PROMPT_MAX) return full;
  // Keep the creator's words whole and trim the style tail instead.
  const room = IMAGE_PROMPT_MAX - base.length - 10;
  return room > 20 ? `${base}. Style: ${tail.slice(0, room)}` : base.slice(0, IMAGE_PROMPT_MAX);
}

/** What the boosted description must look like to be shown to the creator. The model's answer is untrusted text. */
export function cleanImproved(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+/g, ' ').trim();
  if (t.length < 20 || t.length > IMAGE_PROMPT_MAX - 120) return null;
  if (/https?:\/\//i.test(t)) return null;
  return t;
}

