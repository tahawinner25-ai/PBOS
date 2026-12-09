import 'server-only';

/**
 * Calls Openverse. Anonymous use is limited (about 20 requests a minute and 200 a day, shared by everyone behind this
 * server's address), so an optional free app registration (OPENVERSE_CLIENT_ID and OPENVERSE_CLIENT_SECRET) is used when set.
 * Error messages never include the credentials.
 */
let token: { value: string; until: number } | null = null;

async function bearer(): Promise<string | null> {
  const id = process.env.OPENVERSE_CLIENT_ID;
  const secret = process.env.OPENVERSE_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (token && token.until > Date.now() + 60_000) return token.value;
  try {
    const res = await fetch('https://api.openverse.org/v1/auth_tokens/token/', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }).toString(), signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof body.access_token !== 'string') return null;
    token = { value: body.access_token, until: Date.now() + (typeof body.expires_in === 'number' ? body.expires_in : 3600) * 1000 };
    return token.value;
  } catch {
    return null;
  }
}

export type OpenverseResult = { ok: true; body: unknown } | { ok: false; status: 429 | 502 | 503; message: string };

export async function openverseFetch(url: string): Promise<OpenverseResult> {
  const auth = await bearer();
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'PBOS-studio', accept: 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, signal: AbortSignal.timeout(12_000) });
    if (res.status === 429) return { ok: false, status: 429, message: 'The free sound library is busy. Try again in a minute.' };
    if (!res.ok) { console.error(`[sounds] openverse HTTP ${res.status}`); return { ok: false, status: 502, message: 'The free sound library returned an error. Try again.' }; }
    return { ok: true, body: await res.json() };
  } catch {
    return { ok: false, status: 503, message: 'The free sound library could not be reached. Try again.' };
  }
}
