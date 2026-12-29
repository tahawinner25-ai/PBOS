import 'server-only';
import { cleanPrefs, type AgentPrefs } from '@/lib/agent/preferences';
import type { CreatorContext } from '@/lib/auth';

/** A missing row or table means defaults: preferences never block the agent. */
export async function loadPreferences(supabase: CreatorContext['supabase'], creatorId: string): Promise<AgentPrefs> {
  const { data, error } = await supabase.from('agent_settings').select('prefs').eq('creator_id', creatorId).maybeSingle();
  if (error) console.error('[agent] preferences could not be read:', error.code);
  return cleanPrefs((data as { prefs?: unknown } | null)?.prefs);
}
