import 'server-only';
import { createCompatLlmCaller } from '@/lib/agent/openai-compat';
import type { LlmCall } from '@/lib/agent/llm';
import { studioAiSettings } from '@/lib/studio/ai-settings';
import { withFallback, type FallbackMemory } from '@/lib/studio/llm-fallback';
import { aiReady, callLlm } from '@/lib/server/ai';
import { withBudget } from '@/lib/server/ai-budget';

const memory: FallbackMemory = { skipPrimaryUntil: 0 };

export { studioAiSettings } from '@/lib/studio/ai-settings';

/** The Studio planner works when DeepSeek is configured OR the site's main AI (the one the PBOS Agent uses) is. */
export const studioAiReady = (env: Record<string, string | undefined> = process.env): boolean => studioAiSettings(env) !== null || aiReady();

/**
 * A model caller that asks DeepSeek for a JSON object, with a 55 second limit. If DeepSeek is missing or rejects this server
 * (bad key, no balance), it uses the main AI provider instead, so the planner does not go down with one key. Keys never leave this module.
 */
export function makeStudioLlm(env: Record<string, string | undefined> = process.env, fetchImpl?: typeof fetch): LlmCall {
  const s = studioAiSettings(env);
  const main: LlmCall | null = aiReady() ? callLlm : null;
  const primary: LlmCall = s
    ? createCompatLlmCaller({ apiKey: s.apiKey, model: s.model, baseUrl: s.baseUrl, timeoutMs: 55_000, jsonMode: true, fetchImpl })
    : async () => ({ ok: false, reason: 'not_configured' });
  return withFallback(withBudget(primary), main, memory);
}
