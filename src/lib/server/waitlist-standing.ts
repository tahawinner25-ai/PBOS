import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { mailer } from '@/lib/server/mailer';

/**
 * With email on, a friend counts only once they confirm; without it nobody could confirm, so joining counts.
 * WAITLIST_COUNT_UNCONFIRMED=true does the same while email is set up but not delivering.
 */
export const confirmedOnly = () => mailer() !== null && process.env.WAITLIST_COUNT_UNCONFIRMED !== 'true';

export type Standing = { place: number; total: number; friends: number };

export async function standing(admin: SupabaseClient, id: string): Promise<Standing | null> {
  const [mine, all] = await Promise.all([
    admin.rpc('waitlist_ranked', { p_confirmed_only: confirmedOnly() }).eq('id', id).maybeSingle(),
    admin.from('waitlist').select('id', { count: 'exact', head: true }),
  ]);
  if (mine.error || !mine.data) return null;
  const row = mine.data as { place: number; friends: number };
  return { place: row.place, friends: row.friends, total: all.count ?? row.place };
}
