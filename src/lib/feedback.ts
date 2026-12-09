export const FEEDBACK_KINDS = ['bug', 'confusing', 'idea', 'praise'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const FEEDBACK_MIN = 5;
export const FEEDBACK_MAX = 1500;
export const FEEDBACK_PER_DAY = 5;

export function isFeedbackKind(v: unknown): v is FeedbackKind {
  return typeof v === 'string' && (FEEDBACK_KINDS as readonly string[]).includes(v);
}

export function cleanFeedback(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, FEEDBACK_MAX) : '';
}

/** Only an in-app path is kept (no query string, no host), so a link with tokens in it is never stored. */
export function cleanPage(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return null;
  return raw.split(/[?#]/)[0].slice(0, 120) || null;
}
