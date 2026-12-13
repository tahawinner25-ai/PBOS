'use server';

import { revalidatePath } from 'next/cache';
import { getCreatorContext } from '@/lib/auth';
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
