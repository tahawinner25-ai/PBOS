import { isChallenge } from '@/lib/mcp/oauth';

export type AuthorizeParams = { clientId: string; redirectUri: string; codeChallenge: string; state: string | null };

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The query of /oauth/authorize. Public clients must use PKCE S256; anything else is refused before any screen is shown. */
export function parseAuthorize(q: Record<string, unknown>): { ok: true; value: AuthorizeParams } | { ok: false; error: string } {
  if (str(q.response_type) !== 'code') return { ok: false, error: 'This request is not an authorization-code request.' };
  const clientId = str(q.client_id);
  if (!/^[0-9a-f-]{36}$/.test(clientId)) return { ok: false, error: 'The app did not identify itself correctly.' };
  const redirectUri = str(q.redirect_uri);
  if (redirectUri.length === 0 || redirectUri.length > 300) return { ok: false, error: 'The app gave no return address.' };
  if (str(q.code_challenge_method) !== 'S256' || !isChallenge(q.code_challenge)) return { ok: false, error: 'The app did not use the required security check (PKCE).' };
  const state = typeof q.state === 'string' ? q.state : null;
  if (state !== null && state.length > 512) return { ok: false, error: 'The request was malformed.' };
  return { ok: true, value: { clientId, redirectUri, codeChallenge: q.code_challenge as string, state } };
}

/** The address to send the creator back to, with the code or the refusal. Existing query parameters are kept. */
export function returnUrl(redirectUri: string, params: Record<string, string | null>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v !== null) u.searchParams.set(k, v);
  return u.toString();
}
