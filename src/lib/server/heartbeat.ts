import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Records that a scheduled job just reached the app. Never throws: a missing table or a blip must not break the job. */
export async function beat(db: SupabaseClient, name: string): Promise<void> {
  try {
    await db.from('scheduler_heartbeat').upsert({ name, last_at: new Date().toISOString() }, { onConflict: 'name' });
  } catch { /* the job matters more than its heartbeat */ }
}

export async function lastBeat(db: SupabaseClient, name: string): Promise<string | null> {
  try {
    const { data } = await db.from('scheduler_heartbeat').select('last_at').eq('name', name).maybeSingle();
    return (data as { last_at: string } | null)?.last_at ?? null;
  } catch { return null; }
}
