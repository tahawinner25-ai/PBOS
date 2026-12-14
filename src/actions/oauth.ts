'use server';

import { getCreatorContext } from '@/lib/auth';
import { parseAuthorize, returnUrl } from '@/lib/mcp/authorize';
import { CODE_TTL_S, randomSecret, sha256hex } from '@/lib/mcp/oauth';
import { oauthStore, saveCode } from '@/lib/server/oauth-store';
import { rateLimit } from '@/lib/server/rate-limit';

export type DecideResult = { ok: true; url: string } | { ok: false; error: string };

/**
 * The creator's answer on the approve screen. Everything the browser sends is checked again here: the app must exist, the
 * return address must be exactly one it registered, and the creator must be signed in. Returns where to send the browser.
 */
export async function decideOAuth(input: { allow: boolean; params: Record<string, string> }): Promise<DecideResult> {
  const ctx = await getCreatorContext();
  if (!ctx) return { ok: false, error: 'Sign in first.' };
  const parsed = parseAuthorize({ response_type: 'code', code_challenge_method: 'S256', ...input.params });
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const p = parsed.value;
  const client = await oauthStore.getClient(p.clientId);
  if (!client || !client.redirectUris.includes(p.redirectUri)) return { ok: false, error: 'This app is not registered with that return address.' };

  if (!input.allow) return { ok: true, url: returnUrl(p.redirectUri, { error: 'access_denied', error_description: 'The creator declined.', state: p.state }) };

  if (!rateLimit(`oauth-allow:${ctx.profile.id}`, 20, 3_600_000).allowed) return { ok: false, error: 'Too many connections in an hour. Try again later.' };
  const code = randomSecret('pbos_ac_');
  const saved = await saveCode({
    codeHash: sha256hex(code), clientId: client.id, creatorId: ctx.profile.id, redirectUri: p.redirectUri, codeChallenge: p.codeChallenge,
    expiresAt: new Date(Date.now() + CODE_TTL_S * 1000).toISOString(),
  });
  if (!saved) return { ok: false, error: 'Could not complete the connection. Try again.' };
  return { ok: true, url: returnUrl(p.redirectUri, { code, state: p.state }) };
}
