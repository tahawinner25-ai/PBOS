/**
 * OAuth 2.1 for the MCP server: public clients, authorization code with PKCE (S256 only), rotating refresh tokens.
 * This file is pure (no database): the store is passed in, so the rules are testable. Secrets are random and only their
 * SHA-256 hash is ever stored.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const CODE_TTL_S = 120;
export const ACCESS_TTL_S = 3600;
export const REFRESH_TTL_S = 30 * 86_400;
export const SCOPE = 'pbos';
export const MAX_REDIRECT_URIS = 5;

export const randomSecret = (prefix: string): string => `${prefix}${randomBytes(32).toString('base64url')}`;
export const sha256hex = (s: string): string => createHash('sha256').update(s).digest('hex');
export const challengeOf = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url');

const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
export const isChallenge = (s: unknown): s is string => typeof s === 'string' && CHALLENGE.test(s);

/** PKCE (S256): the verifier the client sends at the token step must hash to the challenge it sent at the authorize step. */
export function verifyPkce(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== 'string' || !VERIFIER.test(verifier)) return false;
  const a = Buffer.from(challengeOf(verifier));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** https, or plain http only for a loopback address (local tools). No credentials, no fragment, a sensible length. */
export function validRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 300) return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.username || u.password || u.hash) return false;
  if (u.protocol === 'https:') return u.hostname.includes('.') || u.hostname === 'localhost';
  return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]');
}

export type Registration = { name: string; redirectUris: string[] };
export function validateRegistration(body: Record<string, unknown>): { ok: true; value: Registration } | { ok: false; error: 'invalid_redirect_uri' | 'invalid_client_metadata'; description: string } {
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > MAX_REDIRECT_URIS || !uris.every(validRedirectUri)) {
    return { ok: false, error: 'invalid_redirect_uri', description: `Give 1 to ${MAX_REDIRECT_URIS} redirect_uris. Each must be https (or http on localhost), with no credentials or fragment.` };
  }
  const method = body.token_endpoint_auth_method;
  if (method !== undefined && method !== 'none') return { ok: false, error: 'invalid_client_metadata', description: 'Only public clients (token_endpoint_auth_method "none") with PKCE are supported.' };
  const grants = body.grant_types;
  if (grants !== undefined && (!Array.isArray(grants) || !grants.every((g) => g === 'authorization_code' || g === 'refresh_token'))) {
    return { ok: false, error: 'invalid_client_metadata', description: 'Supported grant types: authorization_code, refresh_token.' };
  }
  const rawName = typeof body.client_name === 'string' ? body.client_name : '';
  const name = rawName.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'An AI app';
  return { ok: true, value: { name, redirectUris: [...new Set(uris as string[])] } };
}

/* ── the token endpoint, against a store ─────────────────────────────── */

export type ClientRow = { id: string; name: string; redirectUris: string[] };
export type CodeRow = { clientId: string; creatorId: string; redirectUri: string; codeChallenge: string };
export type RefreshRow = { creatorId: string; clientId: string };
export interface OAuthStore {
  getClient(id: string): Promise<ClientRow | null>;
  /** Atomically marks an unused, unexpired code as used and returns it; null if it was unknown, used or expired. */
  consumeCode(codeHash: string, nowIso: string): Promise<CodeRow | null>;
  /** Atomically revokes an unrevoked, unexpired refresh token and returns who it belonged to; null otherwise. */
  consumeRefresh(refreshHash: string, nowIso: string): Promise<RefreshRow | null>;
  insertTokens(row: { creatorId: string; clientId: string; accessHash: string; refreshHash: string; accessExpiresAt: string; refreshExpiresAt: string }): Promise<boolean>;
}
export type TokenFail = { ok: false; status: 400 | 401; error: 'invalid_request' | 'invalid_client' | 'invalid_grant' | 'unsupported_grant_type'; description: string };
export type TokenOk = { ok: true; body: { access_token: string; token_type: 'Bearer'; expires_in: number; refresh_token: string; scope: string } };

const fail = (error: TokenFail['error'], description: string, status: 400 | 401 = 400): TokenFail => ({ ok: false, status, error, description });
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

async function mint(store: OAuthStore, creatorId: string, clientId: string, nowMs: number): Promise<TokenOk | TokenFail> {
  const access = randomSecret('pbos_at_');
  const refresh = randomSecret('pbos_rt_');
  const saved = await store.insertTokens({
    creatorId, clientId, accessHash: sha256hex(access), refreshHash: sha256hex(refresh),
    accessExpiresAt: new Date(nowMs + ACCESS_TTL_S * 1000).toISOString(), refreshExpiresAt: new Date(nowMs + REFRESH_TTL_S * 1000).toISOString(),
  });
  if (!saved) return fail('invalid_request', 'Could not issue a token. Try again.');
  return { ok: true, body: { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: SCOPE } };
}

/** Handles the form fields of POST /token. Never throws; every failure is an RFC 6749 error. */
export async function handleTokenRequest(store: OAuthStore, form: Record<string, unknown>, nowMs: number): Promise<TokenOk | TokenFail> {
  const clientId = str(form.client_id);
  if (!/^[0-9a-f-]{36}$/.test(clientId)) return fail('invalid_client', 'Unknown client.', 401);
  const client = await store.getClient(clientId);
  if (!client) return fail('invalid_client', 'Unknown client.', 401);
  const nowIso = new Date(nowMs).toISOString();

  if (form.grant_type === 'authorization_code') {
    const code = str(form.code);
    if (code.length < 20 || code.length > 200) return fail('invalid_grant', 'The code is not valid.');
    const row = await store.consumeCode(sha256hex(code), nowIso);
    // Consumed first: a code that fails any check below is already spent, so it cannot be retried with other values.
    if (!row || row.clientId !== client.id) return fail('invalid_grant', 'The code is not valid, expired, or already used.');
    if (str(form.redirect_uri) !== row.redirectUri) return fail('invalid_grant', 'redirect_uri does not match the authorization request.');
    if (!verifyPkce(form.code_verifier, row.codeChallenge)) return fail('invalid_grant', 'PKCE verification failed.');
    return mint(store, row.creatorId, client.id, nowMs);
  }
  if (form.grant_type === 'refresh_token') {
    const token = str(form.refresh_token);
    if (!token.startsWith('pbos_rt_') || token.length > 200) return fail('invalid_grant', 'The refresh token is not valid.');
    const row = await store.consumeRefresh(sha256hex(token), nowIso);
    if (!row || row.clientId !== client.id) return fail('invalid_grant', 'The refresh token is not valid, expired, or already used.');
    return mint(store, row.creatorId, client.id, nowMs);
  }
  return fail('unsupported_grant_type', 'Supported: authorization_code, refresh_token.');
}
