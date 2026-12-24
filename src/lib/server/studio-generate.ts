import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isRequestId, providerPayload, readPoll, safeResultUrl, type GenerateRequest, type PollOutcome } from '@/lib/studio/generate';

const BASE = 'https://api.muapi.ai/api/v1';
export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

/**
 * When the provider says the account is out of credits (or rejects the key), generation is switched off on this server
 * instance for a while, so creators see "not switched on" instead of a failed attempt each time. The site owner fixes it
 * at the provider; it comes back by itself after the pause, or on the next deploy.
 */
let pausedUntil = 0;
export const GENERATION_PAUSE_MS = 30 * 60 * 1000;
export function pauseGeneration(ms: number = GENERATION_PAUSE_MS): void { pausedUntil = Date.now() + ms; }

/** True when a provider key is set at all (whether or not generation is paused right now). */
export function generateConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.MUAPI_API_KEY && env.MUAPI_API_KEY.trim().length > 8);
}

export function generateReady(env: Record<string, string | undefined> = process.env): boolean {
  if (env === process.env && Date.now() < pausedUntil) return false;
  return generateConfigured(env);
}

/** Per-creator daily cap on generated clips (STUDIO_GENERATE_DAILY_LIMIT, default 5). Each one costs provider credits. */
export function generateDailyLimit(env: Record<string, string | undefined> = process.env): number {
  const n = Number.parseInt(env.STUDIO_GENERATE_DAILY_LIMIT ?? '', 10);
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : 5;
}

async function call(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const key = process.env.MUAPI_API_KEY ?? '';
  return fetch(`${BASE}/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'x-api-key': key },
    signal: AbortSignal.timeout(timeoutMs),
    cache: 'no-store',
  });
}

/** Starts a generation. Returns the provider's request id, or a safe error code. Never returns the key or provider text. */
export async function submitGeneration(req: GenerateRequest, imageUrl?: string): Promise<{ ok: true; id: string } | { ok: false; code: 'provider_error' | 'unauthorized' | 'timeout' | 'no_credits' | 'rejected' }> {
  try {
    const res = await call(req.model, { method: 'POST', body: JSON.stringify(providerPayload(req, imageUrl)) }, 25_000);
    if (res.status === 401 || res.status === 403) { pauseGeneration(); return { ok: false, code: 'unauthorized' }; }
    if (!res.ok) {
      // Log the status and the provider's short reason (never the prompt or the key) so a failure can be told apart later.
      let why = '';
      try { why = (await res.text()).replace(/\s+/g, ' ').slice(0, 160); } catch { /* status is enough */ }
      console.error(`[generate] ${req.model} failed: HTTP ${res.status} ${why.replace(req.prompt, '[prompt]')}`);
      if (res.status === 402 || /credit|balance|insufficient|quota/i.test(why)) { pauseGeneration(); return { ok: false, code: 'no_credits' }; }
      if (res.status === 400 || res.status === 404 || res.status === 422) return { ok: false, code: 'rejected' };
      return { ok: false, code: 'provider_error' };
    }
    const body = (await res.json()) as { request_id?: unknown; id?: unknown };
    const id = body.request_id ?? body.id;
    return isRequestId(id) ? { ok: true, id } : { ok: false, code: 'provider_error' };
  } catch (err) {
    return { ok: false, code: err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'provider_error' };
  }
}

export async function pollGeneration(id: string): Promise<PollOutcome> {
  if (!isRequestId(id)) return { state: 'failed', message: 'That request id is not valid.' };
  try {
    const res = await call(`predictions/${id}/result`, { method: 'GET' }, 20_000);
    if (!res.ok) return res.status >= 500 ? { state: 'running' } : { state: 'failed', message: 'The video could not be checked. Nothing was added.' };
    return readPoll(await res.json());
  } catch {
    return { state: 'running' };
  }
}

/** Streams a finished video through this server (so the browser only talks to PBOS). Rejects unsafe URLs and oversized files. */
export async function fetchVideo(url: string): Promise<{ ok: true; body: ReadableStream<Uint8Array>; type: string; length: number | null } | { ok: false }> {
  const safe = safeResultUrl(url);
  if (!safe) return { ok: false };
  try {
    const res = await fetch(safe, { redirect: 'error', signal: AbortSignal.timeout(50_000), cache: 'no-store' });
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const length = Number(res.headers.get('content-length'));
    if (!res.ok || !res.body || !['video/mp4', 'video/webm', 'video/quicktime'].includes(type)) return { ok: false };
    if (Number.isFinite(length) && length > MAX_VIDEO_BYTES) return { ok: false };
    return { ok: true, body: res.body, type, length: Number.isFinite(length) && length > 0 ? length : null };
  } catch {
    return { ok: false };
  }
}

/** Reads a finished video fully into memory, refusing anything over the storage limit. Returns null on any problem. */
export async function downloadVideo(url: string, maxBytes = MAX_LIBRARY_VIDEO_BYTES): Promise<Uint8Array | null> {
  const video = await fetchVideo(url);
  if (!video.ok) return null;
  const reader = video.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

/** The library bucket accepts objects up to 50 MiB. */
export const MAX_LIBRARY_VIDEO_BYTES = 50 * 1024 * 1024;

/**
 * A 10 minute link to one of the creator's own library pictures, for image-to-video. Only an image that belongs to this
 * creator can be linked. The link goes to the video provider, so callers must have the creator's explicit agreement first.
 */
export async function imageLinkFor(admin: SupabaseClient, creatorId: string, assetId: string): Promise<string | null> {
  const { data, error } = await admin.from('media_assets').select('bucket, storage_path, kind').eq('id', assetId).eq('creator_id', creatorId).maybeSingle();
  const row = data as { bucket: string; storage_path: string; kind: string } | null;
  if (error || !row || row.kind !== 'image') return null;
  const signed = await admin.storage.from(row.bucket).createSignedUrl(row.storage_path, 600);
  return signed.error || !signed.data?.signedUrl ? null : signed.data.signedUrl;
}
