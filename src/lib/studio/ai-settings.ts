/**
 * The Studio assistant's DeepSeek settings, read from the environment. Pure (no server-only import) so it is tested;
 * the only caller that uses the key is src/lib/server/studio-ai.ts, which is server-only.
 *   DEEPSEEK_API_KEY   the API key. Without it the assistant answers "not set up" and nothing is sent anywhere.
 *   DEEPSEEK_MODEL     model identifier. Default "deepseek-flash", which DeepSeek's docs say is served by DeepSeek-V4.1-Flash.
 *   DEEPSEEK_BASE_URL  default https://api.deepseek.com (https only).
 *
 * To use a different provider for the Studio planner (any OpenAI-compatible chat API), set these instead; they win over DEEPSEEK_*:
 *   STUDIO_AI_API_KEY, STUDIO_AI_MODEL (required with a new key), STUDIO_AI_BASE_URL (https only)
 * STUDIO_AI_PROVIDER=main turns the dedicated provider off, so the Studio planner uses the site's main AI.
 * Source: https://api-docs.deepseek.com (OpenAI-compatible POST {base}/chat/completions, Bearer key, response_format json_object).
 */
export const DEEPSEEK_DEFAULT_BASE_URL = 'https://api.deepseek.com';
export const DEEPSEEK_DEFAULT_MODEL = 'deepseek-flash';

export type StudioAiSettings = { apiKey: string; model: string; baseUrl: string };

/** Returns the settings, or null when none is configured, it is turned off, or the base URL is not https. */
export function studioAiSettings(env: Record<string, string | undefined> = process.env): StudioAiSettings | null {
  if (env.STUDIO_AI_PROVIDER?.trim().toLowerCase() === 'main') return null;
  const custom = env.STUDIO_AI_API_KEY?.trim();
  if (custom) {
    const model = env.STUDIO_AI_MODEL?.trim();
    const baseUrl = env.STUDIO_AI_BASE_URL?.trim().replace(/\/+$/, '');
    if (!model || !baseUrl || !/^https:\/\//i.test(baseUrl)) return null;
    return { apiKey: custom, model, baseUrl };
  }
  const apiKey = env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) return null;
  const baseUrl = (env.DEEPSEEK_BASE_URL?.trim() || DEEPSEEK_DEFAULT_BASE_URL).replace(/\/+$/, '');
  if (!/^https:\/\//i.test(baseUrl)) return null;
  const model = env.DEEPSEEK_MODEL?.trim() || DEEPSEEK_DEFAULT_MODEL;
  return { apiKey, model, baseUrl };
}

export const studioAiReady = (env: Record<string, string | undefined> = process.env): boolean => studioAiSettings(env) !== null;
