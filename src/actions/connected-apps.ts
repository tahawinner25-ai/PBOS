'use server';

import { revalidatePath } from 'next/cache';
import { getCreatorContext } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { revokeApp } from '@/lib/server/oauth-store';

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
