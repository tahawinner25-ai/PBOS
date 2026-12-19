'use server';

import { revalidatePath } from 'next/cache';
import { getCreatorContext } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { revokeApp } from '@/lib/server/oauth-store';
import { cleanTokenName } from '@/lib/agent-token';
import { createAgentToken, revokeAgentToken } from '@/lib/server/agent-tokens';
import { rateLimit } from '@/lib/server/rate-limit';

export type Disconnect = { ok: true } | { ok: false; error: string };

/** Cuts an AI app off right away: its access and refresh tokens stop working. */
export async function disconnectApp(clientId: string): Promise<Disconnect> {
  const ctx = await getCreatorContext();
  if (!ctx) return { ok: false, error: 'Sign in first.' };
  if (!/^[0-9a-f-]{36}$/.test(clientId)) return { ok: false, error: 'Unknown app.' };
  const ok = await revokeApp(ctx.profile.id, clientId);
  if (!ok) return { ok: false, error: 'Could not disconnect it. Try again.' };
  revalidatePath('/settings');
  return { ok: true };
}

/** Switches "connected apps may confirm waiting actions after you say yes in their chat" on or off. Off by default. */
export async function setAllowConfirm(on: boolean): Promise<Disconnect> {
  const ctx = await getCreatorContext();
  if (!ctx) return { ok: false, error: 'Sign in first.' };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: 'Not set up on this server.' };
  const { error } = await admin.from('mcp_settings').upsert({ creator_id: ctx.profile.id, allow_confirm: on === true, updated_at: new Date().toISOString() }, { onConflict: 'creator_id' });
  if (error) return { ok: false, error: 'Could not save the setting. Try again.' };
  revalidatePath('/settings');
  return { ok: true };
}

export type NewToken = { ok: true; token: string } | { ok: false; error: string };

/** Makes a personal access token for a script or an AI agent. The token is returned once and cannot be shown again. */
export async function createToken(name: string): Promise<NewToken> {
  const ctx = await getCreatorContext();
  if (!ctx) return { ok: false, error: 'Sign in first.' };
  if (!rateLimit(`agent-token:${ctx.profile.id}`, 10, 3_600_000).allowed) return { ok: false, error: 'Too many tokens made in the last hour. Try again later.' };
  const clean = cleanTokenName(name);
  if (!clean.ok) return clean;
  const made = await createAgentToken(ctx.profile.id, clean.name);
  if (made.ok) revalidatePath('/settings');
  return made;
}

export async function revokeToken(id: string): Promise<Disconnect> {
  const ctx = await getCreatorContext();
  if (!ctx) return { ok: false, error: 'Sign in first.' };
  if (!/^[0-9a-f-]{36}$/.test(id)) return { ok: false, error: 'Unknown token.' };
  if (!(await revokeAgentToken(ctx.profile.id, id))) return { ok: false, error: 'Could not revoke it. Try again.' };
  revalidatePath('/settings');
  return { ok: true };
}
