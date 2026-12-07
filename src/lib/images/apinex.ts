/**
 * Image generation through APInex (api.apinex.bond), an OpenAI-compatible gateway: POST /v1/images/generations with
 * `response_format: "b64_json"`. Pure: the network and the JPEG conversion are injected, so the request shape, the
 * error mapping and the "what came back is really an image" check are unit-tested without a key.
 *
 * What comes back is untrusted: it is checked by its first bytes and converted to JPEG (the library and Instagram
 * publishing need JPEG). Error messages never include the prompt, the key or the provider's raw error body.
 */
import { MEDIA_MAX_BYTES, sniffMedia } from '../media-sniff';
import type { Aspect, ImageFailure, ImageFailureReason, ImageResult } from './openai';

export const APINEX_DEFAULT_MODEL = 'grok-imagine-2';
export const APINEX_BASE_URL = 'https://api.apinex.bond';

/** The key may be stored as APINEX_KEY or APINEX_API_KEY. */
export function apinexKey(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.APINEX_KEY?.trim() || env.APINEX_API_KEY?.trim() || undefined;
}

/** Model names go in the request body only if they look like model names. */
export function safeApinexModel(raw: string | undefined): string {
  return raw && /^[a-z0-9][a-z0-9._/-]{1,80}$/i.test(raw) ? raw : APINEX_DEFAULT_MODEL;
}

const SHAPES: Record<Aspect, { size: string; aspect_ratio: string; width: number; height: number }> = {
  square: { size: '1024x1024', aspect_ratio: '1:1', width: 1024, height: 1024 },
  landscape: { size: '1792x1024', aspect_ratio: '16:9', width: 1792, height: 1024 },
  portrait: { size: '1024x1792', aspect_ratio: '9:16', width: 1024, height: 1792 },
};

export type Normalized = { bytes: Uint8Array; width: number; height: number };
/** Turns PNG/WebP/JPEG bytes into a JPEG and reports its size. Returns null when it cannot. */
export type ToJpeg = (bytes: Uint8Array, mime: string) => Promise<Normalized | null>;

export type ApinexConfig = { apiKey?: string; model?: string; baseUrl?: string; timeoutMs?: number; fetchImpl?: typeof fetch; toJpeg?: ToJpeg };

const fail = (reason: ImageFailureReason, message: string): ImageFailure => ({ ok: false, reason, message });

function decodeBase64(b64: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64) || b64.length > Math.ceil((MEDIA_MAX_BYTES * 4) / 3) + 8) return null;
  try {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  } catch {
    return null;
  }
}

/** Default converter: sharp (already installed with Next). The name is held in a variable so the bundler leaves it alone. */
export const sharpToJpeg: ToJpeg = async (bytes) => {
  try {
    const name = 'sharp';
    const mod = (await import(/* webpackIgnore: true */ name)) as { default: (input: Buffer) => { jpeg(o: { quality: number }): { toBuffer(o: { resolveWithObject: true }): Promise<{ data: Buffer; info: { width: number; height: number } }> } } };
    const out = await mod.default(Buffer.from(bytes)).jpeg({ quality: 92 }).toBuffer({ resolveWithObject: true });
    return { bytes: new Uint8Array(out.data), width: out.info.width, height: out.info.height };
  } catch {
    return null;
  }
};

export async function generateApinexImage(cfg: ApinexConfig, req: { prompt: string; aspect: Aspect }): Promise<ImageResult> {
  if (!cfg.apiKey) return fail('not_configured', 'The APInex image provider is not set up (APINEX_KEY is missing).');
  const model = safeApinexModel(cfg.model);
  const shape = SHAPES[req.aspect];
  const doFetch = cfg.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs ?? 100_000);
  try {
    const res = await doFetch(`${cfg.baseUrl ?? APINEX_BASE_URL}/v1/images/generations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({ model, prompt: req.prompt, n: 1, size: shape.size, aspect_ratio: shape.aspect_ratio, response_format: 'b64_json' }),
      signal: controller.signal,
    });
    if (!res.ok) {
      if (res.status === 429) return fail('rate_limited', 'The image provider is busy or its limit was reached. Try again in a minute.');
      if (res.status === 402) {
        console.error('[images] apinex balance is empty (HTTP 402)');
        return fail('http_error', 'The image service is not available right now. The site owner has been notified in the server log.');
      }
      if (res.status === 401 || res.status === 403) {
        console.error(`[images] apinex rejected credentials (HTTP ${res.status})`);
        return fail('http_error', 'The image service is not available right now. The site owner has been notified in the server log.');
      }
      if (res.status === 400) return fail('refused', 'The image provider declined this description. Describe something different and try again.');
      console.error(`[images] apinex error HTTP ${res.status}`);
      return fail('http_error', 'The image provider returned an error. Try again.');
    }
    const body = (await res.json()) as { data?: Array<{ b64_json?: unknown }> };
    const b64 = body.data?.[0]?.b64_json;
    if (typeof b64 !== 'string') return fail('bad_response', 'The image provider returned no image. Try again.');
    const raw = decodeBase64(b64);
    if (!raw || raw.length === 0 || raw.length > MEDIA_MAX_BYTES) return fail('bad_response', 'The image provider returned an unusable file. Try again.');
    const sniffed = sniffMedia(raw);
    if (!sniffed || sniffed.kind !== 'image') return fail('bad_response', 'The image provider returned a file that is not an image, so it was discarded.');
    const normalized = await (cfg.toJpeg ?? sharpToJpeg)(raw, sniffed.mime);
    if (normalized) {
      const check = sniffMedia(normalized.bytes);
      if (!check || check.mime !== 'image/jpeg' || normalized.bytes.length > MEDIA_MAX_BYTES) return fail('bad_response', 'The image provider returned an unusable file. Try again.');
      return { ok: true, bytes: normalized.bytes, mime: 'image/jpeg', width: normalized.width, height: normalized.height, provider: 'apinex', model };
    }
    // No converter available: only a file that is already a JPEG can be used.
    if (sniffed.mime === 'image/jpeg') return { ok: true, bytes: raw, mime: 'image/jpeg', width: shape.width, height: shape.height, provider: 'apinex', model };
    return fail('bad_response', 'The image provider returned a file that could not be converted to JPEG, so it was discarded.');
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return fail('timeout', 'The image took too long to generate. Try again, or use a simpler description.');
    return fail('network', 'The image provider could not be reached. Try again.');
  } finally {
    clearTimeout(timer);
  }
}
