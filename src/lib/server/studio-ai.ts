import 'server-only';
import { createCompatLlmCaller } from '@/lib/agent/openai-compat';
import type { LlmCall } from '@/lib/agent/llm';
import { studioAiSettings } from '@/lib/studio/ai-settings';

export { studioAiReady, studioAiSettings } from '@/lib/studio/ai-settings';

/** A model caller that asks DeepSeek for a JSON object, with a 40 second limit. The key never leaves this module. */
export function makeStudioLlm(env: Record<string, string | undefined> = process.env, fetchImpl?: typeof fetch): LlmCall {
  const s = studioAiSettings(env);
  if (!s) return async () => ({ ok: false, reason: 'not_configured' });
  return createCompatLlmCaller({ apiKey: s.apiKey, model: s.model, baseUrl: s.baseUrl, timeoutMs: 40_000, jsonMode: true, fetchImpl });
}
