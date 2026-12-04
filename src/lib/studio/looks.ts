/**
 * Colour looks for the Studio. A look is a small, fixed recipe of CSS filter functions that PBOS applies to the whole
 * finished frame (preview and export) with the canvas 2D filter. Nothing here is user- or model-supplied text: the
 * model can only pick an id from this list, and the filter string is built from the table below.
 */
export const LOOK_IDS = ['warm', 'cool', 'cinematic', 'vivid', 'black_and_white', 'vintage', 'faded', 'high_contrast'] as const;
export type LookId = (typeof LOOK_IDS)[number];

export const LOOKS: Record<LookId, { name: string; description: string; filter: string }> = {
  warm: { name: 'Warm', description: 'Golden, sunny tones', filter: 'sepia(0.25) saturate(1.15) hue-rotate(-8deg) brightness(1.03)' },
  cool: { name: 'Cool', description: 'Crisp, blue-leaning tones', filter: 'saturate(1.05) hue-rotate(12deg) brightness(1.02) contrast(1.03)' },
  cinematic: { name: 'Cinematic', description: 'Higher contrast, slightly muted, a touch of warmth', filter: 'contrast(1.18) saturate(0.9) brightness(0.96) sepia(0.12)' },
  vivid: { name: 'Vivid', description: 'Punchy, saturated colour', filter: 'saturate(1.5) contrast(1.1)' },
  black_and_white: { name: 'Black and white', description: 'Monochrome with a little extra contrast', filter: 'grayscale(1) contrast(1.1)' },
  vintage: { name: 'Vintage', description: 'Faded sepia film feel', filter: 'sepia(0.45) contrast(0.95) saturate(0.85) brightness(1.05)' },
  faded: { name: 'Faded', description: 'Soft, low-contrast, washed out', filter: 'contrast(0.88) saturate(0.8) brightness(1.08)' },
  high_contrast: { name: 'High contrast', description: 'Deep shadows and bright highlights', filter: 'contrast(1.4) saturate(1.1)' },
};

export const isLookId = (v: unknown): v is LookId => typeof v === 'string' && (LOOK_IDS as readonly string[]).includes(v);

/** The canvas filter string for a look, or "none". */
export function lookFilter(id: LookId | null | undefined): string {
  return id && isLookId(id) ? LOOKS[id].filter : 'none';
}
