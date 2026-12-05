/**
 * AI clip generation for Studio, through the Muapi gateway (the open-source Open Generative AI project, MIT, uses the same API).
 * This module is pure: it validates what the creator asked for and builds the provider payload.
 * Unlike the editing assistant, generation DOES send the written prompt to a third party, so the chat asks first.
 * No media from the timeline is ever sent; only the typed prompt and the chosen settings.
 */
import { cleanText } from './edit-proposal';

export const GENERATE_MODELS = {
  'seedance-lite-t2v': { label: 'Seedance 1.0 Lite (fast, cheapest)', maxDuration: 8 },
  'seedance-pro-t2v': { label: 'Seedance 1.0 Pro (better quality)', maxDuration: 8 },
} as const;

export type GenerateModelId = keyof typeof GENERATE_MODELS;
export const GENERATE_ASPECTS = ['16:9', '9:16', '1:1'] as const;
export type GenerateAspect = (typeof GENERATE_ASPECTS)[number];
export const MAX_PROMPT_CHARS = 600;
export const MIN_DURATION = 3;

export interface GenerateRequest {
  model: GenerateModelId;
  prompt: string;
  aspect: GenerateAspect;
  duration: number;
}

export type Checked = { ok: true; request: GenerateRequest } | { ok: false; error: string };

const isModel = (v: unknown): v is GenerateModelId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(GENERATE_MODELS, v);

/** Accepts untrusted input. Anything outside the allowlist is rejected, never coerced to something expensive. */
export function checkGenerateRequest(raw: unknown): Checked {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'The request must be an object.' };
  const r = raw as Record<string, unknown>;
  const model = r.model === undefined ? 'seedance-lite-t2v' : r.model;
  if (!isModel(model)) return { ok: false, error: 'That model is not available.' };
  if (typeof r.prompt !== 'string') return { ok: false, error: 'Describe the clip you want.' };
  const prompt = cleanText(r.prompt);
  if (prompt.length < 3) return { ok: false, error: 'Describe the clip you want.' };
  if (prompt.length > MAX_PROMPT_CHARS) return { ok: false, error: `Keep the description under ${MAX_PROMPT_CHARS} characters.` };
  const aspect = r.aspect === undefined ? '16:9' : r.aspect;
  if (!(GENERATE_ASPECTS as readonly unknown[]).includes(aspect)) return { ok: false, error: 'Pick 16:9, 9:16 or 1:1.' };
  const duration = r.duration === undefined ? 5 : r.duration;
  if (typeof duration !== 'number' || !Number.isInteger(duration) || duration < MIN_DURATION || duration > GENERATE_MODELS[model].maxDuration) {
    return { ok: false, error: `The clip length must be a whole number from ${MIN_DURATION} to ${GENERATE_MODELS[model].maxDuration} seconds.` };
  }
  return { ok: true, request: { model, prompt, aspect: aspect as GenerateAspect, duration } };
}

/** The body sent to the provider. The lowest resolution is always used so a request stays cheap. */
export function providerPayload(req: GenerateRequest): Record<string, unknown> {
  return { prompt: req.prompt, aspect_ratio: req.aspect, duration: req.duration, resolution: '480p' };
}

export type PollOutcome = { state: 'running' } | { state: 'done'; url: string } | { state: 'failed'; message: string };

/** Reads a provider status response without trusting its shape. */
export function readPoll(body: unknown): PollOutcome {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const status = typeof b.status === 'string' ? b.status.toLowerCase() : '';
  if (['completed', 'succeeded', 'success'].includes(status)) {
    const outputs = Array.isArray(b.outputs) ? b.outputs : [];
    const nested = b.output && typeof b.output === 'object' ? (b.output as Record<string, unknown>).url : undefined;
    const url = typeof outputs[0] === 'string' ? outputs[0] : typeof b.url === 'string' ? b.url : typeof nested === 'string' ? nested : '';
    return url ? { state: 'done', url } : { state: 'failed', message: 'The provider finished but returned no video.' };
  }
  if (['failed', 'error', 'cancelled', 'canceled'].includes(status)) return { state: 'failed', message: 'The video could not be generated. Nothing was added.' };
  return { state: 'running' };
}

/** A result URL is only fetched when it is plain https to a named host (no IPs, no localhost, no credentials). */
export function safeResultUrl(value: string): URL | null {
  let u: URL;
  try { u = new URL(value); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (/^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.')) return null;
  return u;
}

/** Request ids come back from the provider and are put in a URL path, so they are restricted to a safe alphabet. */
export const isRequestId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{6,80}$/.test(v);
