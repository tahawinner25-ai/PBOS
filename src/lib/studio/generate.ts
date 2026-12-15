/**
 * AI clip generation for Studio, through the Muapi gateway (the open-source Open Generative AI project, MIT, uses the same API).
 * This module is pure: it validates what the creator asked for and builds the provider payload.
 * Unlike the editing assistant, generation DOES send the written prompt to a third party, so the chat asks first.
 * No media from the timeline is ever sent; only the typed prompt and the chosen settings.
 */
import { cleanText } from './edit-proposal';

/**
 * The models creators can pick. The id is also the provider's endpoint name, so only ids listed here can ever be called.
 * `lengths` are the whole-second lengths that model accepts; every request is kept at the cheapest resolution it offers.
 */
export type ModelSpec = {
  label: string;
  /** text-to-video, or image-to-video (starts from one picture the creator chooses and agrees to send). */
  kind: 't2v' | 'i2v';
  lengths: readonly number[];
  /** Shapes the model understands. A model that picks its own shape is offered no choice. */
  aspects: readonly GenerateAspect[];
  /** What it is good for, shown under the picker. */
  note: string;
};

const ALL_ASPECTS = ['16:9', '9:16', '1:1'] as const;
const upTo8 = [3, 4, 5, 6, 7, 8] as const;

export const GENERATE_MODELS = {
  'seedance-lite-t2v': { label: 'Seedance 1.0 Lite (fast, cheapest)', kind: 't2v', lengths: upTo8, aspects: ALL_ASPECTS, note: 'Quick, low cost drafts.' },
  'seedance-pro-t2v': { label: 'Seedance 1.0 Pro (better quality)', kind: 't2v', lengths: upTo8, aspects: ALL_ASPECTS, note: 'Better detail and motion than Lite.' },
  'wan2.7-text-to-video': { label: 'Wan 2.7 (all-round)', kind: 't2v', lengths: upTo8, aspects: ALL_ASPECTS, note: 'Good all-round text-to-video from Alibaba.' },
  'ltx-2-fast-text-to-video': { label: 'LTX-2 Fast (quick drafts, 6 to 10 s)', kind: 't2v', lengths: [6, 8, 10], aspects: [], note: 'Very fast. It chooses the shape itself and its shortest clip is 6 seconds.' },
  'happywan-image-to-video': { label: 'HappyWan (animate a picture)', kind: 'i2v', lengths: upTo8, aspects: ALL_ASPECTS, note: 'Starts from a picture of yours and animates it. The picture is sent to the video provider.' },
} as const satisfies Record<string, ModelSpec>;

export type GenerateModelId = keyof typeof GENERATE_MODELS;
export const GENERATE_ASPECTS = ['16:9', '9:16', '1:1'] as const;
export type GenerateAspect = (typeof GENERATE_ASPECTS)[number];
export const MAX_PROMPT_CHARS = 600;
export const MIN_DURATION = 3;
export const DEFAULT_MODEL: GenerateModelId = 'seedance-lite-t2v';

export const modelSpec = (id: GenerateModelId): ModelSpec => GENERATE_MODELS[id];

export interface GenerateRequest {
  model: GenerateModelId;
  prompt: string;
  aspect: GenerateAspect;
  duration: number;
  /** Image-to-video only: the id of one of the creator's own library pictures. The server turns it into a short-lived link. */
  imageAssetId?: string;
}

export type Checked = { ok: true; request: GenerateRequest } | { ok: false; error: string };

const isModel = (v: unknown): v is GenerateModelId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(GENERATE_MODELS, v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Accepts untrusted input. Anything outside the allowlist is rejected, never coerced to something expensive. */
export function checkGenerateRequest(raw: unknown): Checked {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'The request must be an object.' };
  const r = raw as Record<string, unknown>;
  const model = r.model === undefined ? DEFAULT_MODEL : r.model;
  if (!isModel(model)) return { ok: false, error: 'That model is not available.' };
  const spec = GENERATE_MODELS[model] as ModelSpec;
  if (typeof r.prompt !== 'string') return { ok: false, error: 'Describe the clip you want.' };
  const prompt = cleanText(r.prompt);
  if (prompt.length < 3) return { ok: false, error: 'Describe the clip you want.' };
  if (prompt.length > MAX_PROMPT_CHARS) return { ok: false, error: `Keep the description under ${MAX_PROMPT_CHARS} characters.` };
  const aspect = r.aspect === undefined ? '16:9' : r.aspect;
  if (!(GENERATE_ASPECTS as readonly unknown[]).includes(aspect)) return { ok: false, error: 'Pick 16:9, 9:16 or 1:1.' };
  const fallback = spec.lengths.includes(5) ? 5 : spec.lengths[0];
  const duration = r.duration === undefined ? fallback : r.duration;
  if (typeof duration !== 'number' || !Number.isInteger(duration) || !spec.lengths.includes(duration)) {
    return { ok: false, error: `${spec.label.split(' (')[0]} makes clips of ${spec.lengths.join(', ')} seconds.` };
  }
  let imageAssetId: string | undefined;
  if (spec.kind === 'i2v') {
    if (typeof r.imageAssetId !== 'string' || !UUID.test(r.imageAssetId)) return { ok: false, error: 'Choose a picture from your library to animate.' };
    imageAssetId = r.imageAssetId.toLowerCase();
  } else if (r.imageAssetId !== undefined) {
    return { ok: false, error: 'This model does not start from a picture.' };
  }
  return { ok: true, request: { model, prompt, aspect: aspect as GenerateAspect, duration, ...(imageAssetId ? { imageAssetId } : {}) } };
}

/**
 * The body sent to the provider. The lowest resolution a model offers is always used so a request stays cheap, and sound is
 * switched off. `imageUrl` is a short-lived link the server made for the picture the creator chose.
 */
export function providerPayload(req: GenerateRequest, imageUrl?: string): Record<string, unknown> {
  switch (req.model) {
    case 'wan2.7-text-to-video':
      return { prompt: req.prompt, aspect_ratio: req.aspect, duration: req.duration, resolution: '720p' };
    case 'ltx-2-fast-text-to-video':
      return { prompt: req.prompt, duration: req.duration, generate_audio: false };
    case 'happywan-image-to-video':
      return { prompt: req.prompt, image_url: imageUrl ?? '', aspect_ratio: req.aspect, duration: req.duration, resolution: '480p', audio: false };
    default:
      return { prompt: req.prompt, aspect_ratio: req.aspect, duration: req.duration, resolution: '480p' };
  }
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
