import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { sha256hex, type ClientRow, type OAuthStore } from '@/lib/mcp/oauth';

/** The OAuth tables are service-key only, so every function here uses the admin client and is scoped by the caller. */
const db = () => createAdminClient();

export const oauthStore: OAuthStore = {
  async getClient(id) {
    const admin = db();
    if (!admin) return null;
    const { data } = await admin.from('oauth_clients').select('id, name, redirect_uris').eq('id', id).maybeSingle();
    const r = data as { id: string; name: string; redirect_uris: string[] } | null;
    return r ? { id: r.id, name: r.name, redirectUris: r.redirect_uris } : null;
  },
  async consumeCode(codeHash, nowIso) {
    const admin = db();
    if (!admin) return null;
    const { data } = await admin.from('oauth_codes').update({ used_at: nowIso }).eq('code_hash', codeHash).is('used_at', null).gt('expires_at', nowIso).select('client_id, creator_id, redirect_uri, code_challenge').maybeSingle();
    const r = data as { client_id: string; creator_id: string; redirect_uri: string; code_challenge: string } | null;
    return r ? { clientId: r.client_id, creatorId: r.creator_id, redirectUri: r.redirect_uri, codeChallenge: r.code_challenge } : null;
  },
  async consumeRefresh(refreshHash, nowIso) {
    const admin = db();
    if (!admin) return null;
    const { data } = await admin.from('oauth_tokens').update({ revoked_at: nowIso }).eq('refresh_hash', refreshHash).is('revoked_at', null).gt('refresh_expires_at', nowIso).select('creator_id, client_id').maybeSingle();
    const r = data as { creator_id: string; client_id: string } | null;
    return r ? { creatorId: r.creator_id, clientId: r.client_id } : null;
  },
  async insertTokens(row) {
    const admin = db();
    if (!admin) return false;
    const { error } = await admin.from('oauth_tokens').insert({
      creator_id: row.creatorId, client_id: row.clientId, access_hash: row.accessHash, refresh_hash: row.refreshHash,
      access_expires_at: row.accessExpiresAt, refresh_expires_at: row.refreshExpiresAt,
    });
    if (error) console.error('[oauth] insertTokens:', error.code);
    return !error;
  },
};

export async function registerClient(name: string, redirectUris: string[]): Promise<string | null> {
  const admin = db();
  if (!admin) return null;
  const { data, error } = await admin.from('oauth_clients').insert({ name, redirect_uris: redirectUris }).select('id').single();
  if (error) { console.error('[oauth] registerClient:', error.code); return null; }
  return (data as { id: string }).id;
}

export async function saveCode(row: { codeHash: string; clientId: string; creatorId: string; redirectUri: string; codeChallenge: string; expiresAt: string }): Promise<boolean> {
  const admin = db();
  if (!admin) return false;
  const { error } = await admin.from('oauth_codes').insert({ code_hash: row.codeHash, client_id: row.clientId, creator_id: row.creatorId, redirect_uri: row.redirectUri, code_challenge: row.codeChallenge, expires_at: row.expiresAt });
  return !error;
}

/** Who an access token belongs to, or null (unknown, expired, revoked). Records use at most every 5 minutes. */
export async function creatorForAccessToken(token: string): Promise<string | null> {
  const admin = db();
  if (!admin) return null;
  const hash = sha256hex(token);
  const nowIso = new Date().toISOString();
  const { data } = await admin.from('oauth_tokens').select('id, creator_id, last_used_at').eq('access_hash', hash).is('revoked_at', null).gt('access_expires_at', nowIso).maybeSingle();
  const r = data as { id: string; creator_id: string; last_used_at: string | null } | null;
  if (!r) return null;
  if (!r.last_used_at || Date.now() - Date.parse(r.last_used_at) > 300_000) await admin.from('oauth_tokens').update({ last_used_at: nowIso }).eq('id', r.id);
  return r.creator_id;
}

export type ConnectedApp = { clientId: string; name: string; connectedAt: string; lastUsedAt: string | null };

/** Apps the creator has connected: one row per app, from tokens that are still valid. */
export async function listConnectedApps(creatorId: string): Promise<ConnectedApp[]> {
  const admin = db();
  if (!admin) return [];
  const nowIso = new Date().toISOString();
  const { data } = await admin.from('oauth_tokens').select('client_id, created_at, last_used_at, oauth_clients(name)').eq('creator_id', creatorId).is('revoked_at', null).gt('refresh_expires_at', nowIso).order('created_at', { ascending: false }).limit(100);
  const rows = (data ?? []) as unknown as Array<{ client_id: string; created_at: string; last_used_at: string | null; oauth_clients: { name: string } | { name: string }[] | null }>;
  const by = new Map<string, ConnectedApp>();
  for (const r of rows) {
    const nm = Array.isArray(r.oauth_clients) ? r.oauth_clients[0]?.name : r.oauth_clients?.name;
    const cur = by.get(r.client_id);
    const used = r.last_used_at;
    if (!cur) by.set(r.client_id, { clientId: r.client_id, name: nm ?? 'An AI app', connectedAt: r.created_at, lastUsedAt: used });
    else if (used && (!cur.lastUsedAt || used > cur.lastUsedAt)) cur.lastUsedAt = used;
  }
  return [...by.values()];
}

export async function revokeApp(creatorId: string, clientId: string): Promise<boolean> {
  const admin = db();
  if (!admin) return false;
  const { error } = await admin.from('oauth_tokens').update({ revoked_at: new Date().toISOString() }).eq('creator_id', creatorId).eq('client_id', clientId).is('revoked_at', null);
  return !error;
}

export type { ClientRow };
