import 'server-only';
import { randomSecret, sha256hex } from '@/lib/mcp/oauth';
import { MAX_ACTIVE_TOKENS, TOKEN_PREFIX, tokenExpiry } from '@/lib/agent-token';
import { createAdminClient } from '@/lib/supabase/admin';

const db = () => createAdminClient();

export type AgentTokenRow = { id: string; name: string; createdAt: string; expiresAt: string; lastUsedAt: string | null };

/** Makes a token and returns it ONCE. Only its hash is stored. Refuses beyond MAX_ACTIVE_TOKENS live tokens. */
export async function createAgentToken(creatorId: string, name: string): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const admin = db();
  if (!admin) return { ok: false, error: 'Not set up on this server.' };
  const nowIso = new Date().toISOString();
  const live = await admin.from('agent_tokens').select('id', { count: 'exact', head: true }).eq('creator_id', creatorId).is('revoked_at', null).gt('expires_at', nowIso);
  if (live.error) return { ok: false, error: 'Could not create the token. Try again.' };
  if ((live.count ?? 0) >= MAX_ACTIVE_TOKENS) return { ok: false, error: `You already have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.` };
  const token = randomSecret(TOKEN_PREFIX);
  const { error } = await admin.from('agent_tokens').insert({ creator_id: creatorId, name, token_hash: sha256hex(token), expires_at: tokenExpiry(new Date()).toISOString() });
  if (error) return { ok: false, error: 'Could not create the token. Try again.' };
  return { ok: true, token };
}

export async function listAgentTokens(creatorId: string): Promise<AgentTokenRow[]> {
  const admin = db();
  if (!admin) return [];
  const { data } = await admin.from('agent_tokens').select('id, name, created_at, expires_at, last_used_at').eq('creator_id', creatorId).is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(20);
  return ((data ?? []) as Array<{ id: string; name: string; created_at: string; expires_at: string; last_used_at: string | null }>).map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, expiresAt: r.expires_at, lastUsedAt: r.last_used_at }));
}

export async function revokeAgentToken(creatorId: string, id: string): Promise<boolean> {
  const admin = db();
  if (!admin) return false;
  const { error } = await admin.from('agent_tokens').update({ revoked_at: new Date().toISOString() }).eq('creator_id', creatorId).eq('id', id).is('revoked_at', null);
  return !error;
}

/** Who a personal access token belongs to, or null (unknown, expired, revoked). Records use at most every 5 minutes. */
export async function creatorForAgentToken(token: string): Promise<string | null> {
  const admin = db();
  if (!admin) return null;
  const nowIso = new Date().toISOString();
  const { data } = await admin.from('agent_tokens').select('id, creator_id, last_used_at').eq('token_hash', sha256hex(token)).is('revoked_at', null).gt('expires_at', nowIso).maybeSingle();
  const r = data as { id: string; creator_id: string; last_used_at: string | null } | null;
  if (!r) return null;
  if (!r.last_used_at || Date.now() - Date.parse(r.last_used_at) > 300_000) await admin.from('agent_tokens').update({ last_used_at: nowIso }).eq('id', r.id);
  return r.creator_id;
}
