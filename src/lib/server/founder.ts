import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { founderIds } from '@/lib/founder-metrics';

/** The owner is whoever is listed in the founders table, or (optionally) in FOUNDER_USER_IDS. */
export async function isFounder(db: SupabaseClient | null, userId: string, profileId: string): Promise<boolean> {
  if (founderIds(process.env.FOUNDER_USER_IDS).includes(userId)) return true;
  if (!db) return false;
  const row = await db.from('founders').select('creator_id').eq('creator_id', profileId).maybeSingle();
  return Boolean(row.data);
}
