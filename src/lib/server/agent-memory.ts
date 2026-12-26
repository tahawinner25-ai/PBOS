import 'server-only';
import { MEMORY_MAX } from '@/lib/agent/memory';
import type { CreatorContext } from '@/lib/auth';

export type Memory = { id: string; note: string };

/** Newest first. A failure means the agent works without notes; it never blocks a request. */
export async function loadMemories(supabase: CreatorContext['supabase'], creatorId: string): Promise<Memory[]> {
  const { data, error } = await supabase.from('agent_memories').select('id, note').eq('creator_id', creatorId).order('created_at', { ascending: false }).limit(MEMORY_MAX);
  if (error) { console.error('[agent] memories could not be read:', error.code); return []; }
  return (data ?? []) as unknown as Memory[];
}
