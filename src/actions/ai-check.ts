'use server';

import { getCreatorContext } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { founderIds } from '@/lib/founder-metrics';
import { createCompatLlmCaller } from '@/lib/agent/openai-compat';
import { aiBudgetToday } from '@/lib/server/ai-budget';
import { explainAiError } from '@/lib/agent/ai-errors';
import { aiConfig, callLlm } from '@/lib/server/ai';
import { studioAiSettings } from '@/lib/server/studio-ai';

export type AiCheckRow = { name: string; used_by: string; state: 'working' | 'failing' | 'not_set'; note: string };
export type AiCheck = { ok: true; rows: AiCheckRow[] } | { ok: false; error: string };

const PROBE = { staticSystem: 'Reply with a JSON object {"ok":true} and nothing else.', user: 'ping', maxTokens: 20 } as const;
const present = (name: string) => Boolean(process.env[name]?.trim());

/** Founder only. Sends one tiny fixed prompt (no creator data) to each text AI provider and reports whether it answered. Keys are never returned. */
export async function checkAiProviders(): Promise<AiCheck> {
  const ctx = await getCreatorContext();
  if (!ctx) return { ok: false, error: 'Sign in first.' };
  const db = createAdminClient();
  let isFounder = founderIds(process.env.FOUNDER_USER_IDS).includes(ctx.user.id);
  if (!isFounder && db) isFounder = Boolean((await db.from('founders').select('creator_id').eq('creator_id', ctx.profile.id).maybeSingle()).data);
  if (!isFounder) return { ok: false, error: 'Only the founder can run this.' };

  const rows: AiCheckRow[] = [];
  const main = aiConfig();
  const mainName = main ? 'Main AI (AI_API_KEY)' : present('ANTHROPIC_API_KEY') ? 'Main AI (Anthropic)' : 'Main AI';
  if (!main && !present('ANTHROPIC_API_KEY')) {
    rows.push({ name: mainName, used_by: 'PBOS Agent, MCP connector, Studio fallback', state: 'not_set', note: 'Set AI_API_KEY (or ANTHROPIC_API_KEY) in Vercel.' });
  } else {
    const r = await callLlm(PROBE);
    rows.push({ name: mainName, used_by: 'PBOS Agent, MCP connector, Studio fallback', state: r.ok ? 'working' : 'failing', note: r.ok ? 'Answered a test request.' : `${r.reason}${r.detail ? ` (${r.detail})` : ''}. ${explainAiError(r.detail) ?? ''}`.trim() });
  }
  const ds = studioAiSettings();
  if (!ds) {
    rows.push({ name: 'Studio AI provider', used_by: 'Studio agent', state: 'not_set', note: 'Not set (or turned off), so the Studio agent uses the main AI.' });
  } else {
    const r = await createCompatLlmCaller({ apiKey: ds.apiKey, model: ds.model, baseUrl: ds.baseUrl, timeoutMs: 20_000, jsonMode: true })(PROBE);
    rows.push({ name: /deepseek/i.test(ds.baseUrl) ? `DeepSeek (${ds.model})` : `Studio AI provider (${ds.model})`, used_by: 'Studio agent', state: r.ok ? 'working' : 'failing', note: r.ok ? 'Answered a test request.' : `${r.reason}${r.detail ? ` (${r.detail})` : ''}. ${explainAiError(r.detail) ?? ''} The Studio agent then falls back to the main AI.`.trim() });
  }
  const budget = await aiBudgetToday();
  if (budget) {
    const off = budget.cap === 0;
    const pct = off ? 0 : Math.round((budget.used / budget.cap) * 100);
    rows.push({ name: 'Daily AI call cap (AI_DAILY_CALL_CAP)', used_by: 'All AI features', state: off || pct < 100 ? 'working' : 'failing', note: off ? 'Turned off (0). Nothing limits total AI calls per day.' : `${budget.used} of ${budget.cap} calls used today (UTC)${pct >= 80 ? '. Close to the cap: raise AI_DAILY_CALL_CAP in Vercel if this is real traffic' : ''}.` });
  }
  // Paid media providers are not pinged (a test costs money); only whether a key is present.
  for (const [name, env, used] of [['Image: APInex', 'APINEX_KEY', 'Library images'], ['Image: OpenAI', 'OPENAI_API_KEY', 'Library images (second choice)'], ['Video: Muapi', 'MUAPI_API_KEY', 'Video tab, plan_clip']] as const) {
    rows.push({ name, used_by: used, state: present(env) ? 'working' : 'not_set', note: present(env) ? 'Key is set (not tested: a test would cost money; failures show in the logs).' : `Set ${env} in Vercel.` });
  }
  return { ok: true, rows };
}
