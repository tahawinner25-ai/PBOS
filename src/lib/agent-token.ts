/** Personal access token format and checks. Pure, so it is tested. */
export const TOKEN_PREFIX = 'pbos_pat_';
export const TOKEN_PATTERN = /^pbos_pat_[A-Za-z0-9_-]{30,100}$/;
export const MAX_ACTIVE_TOKENS = 5;
export const TOKEN_DAYS = 90;

export const looksLikeAgentToken = (t: string): boolean => TOKEN_PATTERN.test(t);

/** A token name is a label for the creator's own list: plain text, 1 to 60 characters. */
export function cleanTokenName(v: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof v !== 'string') return { ok: false, error: 'Give the token a name, for example “Claude Code on my laptop”.' };
  const name = v.replace(/[\u0000-\u001f\u007f<>]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (name.length < 1 || name.length > 60) return { ok: false, error: 'The name must be 1 to 60 characters.' };
  return { ok: true, name };
}

export const tokenExpiry = (now: Date): Date => new Date(now.getTime() + TOKEN_DAYS * 86_400_000);
