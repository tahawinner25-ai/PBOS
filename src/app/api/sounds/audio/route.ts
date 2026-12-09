import { getCreatorContext } from '@/lib/auth';
import { json } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { openverseFetch } from '@/lib/server/openverse';
import { OPENVERSE_API, SOUND_MAX_BYTES, isAllowedSoundUrl, isSoundId, sniffAudio, toSound } from '@/lib/studio/sounds';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Streams one free sound through this server (same origin: no browser cross-site rules, and the page's security policy
 * stays strict). The caller sends only an Openverse id; the file address comes from Openverse's own record and must be
 * on the host allowlist and still CC0 / public domain. Size is capped and the bytes must be real audio.
 */
export async function GET(request: Request) {
  const ctx = await getCreatorContext();
  if (!ctx) return json({ error: 'Sign in to use sounds.' }, 401);
  if (!rateLimit(`sounds-audio:${ctx.user.id}`, 30, 60_000).allowed) return json({ error: 'Too many downloads. Wait a minute.' }, 429);
  const id = new URL(request.url).searchParams.get('id');
  if (!isSoundId(id)) return json({ error: 'Unknown sound.' }, 400);
  const record = await openverseFetch(`${OPENVERSE_API}/audio/${id.toLowerCase()}/`);
  if (!record.ok) return json({ error: record.message }, record.status);
  const sound = toSound(record.body);
  if (!sound) return json({ error: 'That sound is not available for free use.' }, 404);

  let target = sound.url;
  for (let hop = 0; hop < 3; hop += 1) {
    if (!isAllowedSoundUrl(target)) return json({ error: 'That sound is not available.' }, 404);
    let res: Response;
    try {
      res = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'PBOS-studio' } });
    } catch {
      return json({ error: 'The sound could not be downloaded. Try another.' }, 502);
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location');
      if (!next) return json({ error: 'The sound could not be downloaded.' }, 502);
      try { target = new URL(next, target).toString(); } catch { return json({ error: 'The sound could not be downloaded.' }, 502); }
      continue;
    }
    if (!res.ok || !res.body) return json({ error: 'The sound could not be downloaded. Try another.' }, 502);
    const declared = Number.parseInt(res.headers.get('content-length') ?? '', 10);
    if (Number.isFinite(declared) && declared > SOUND_MAX_BYTES) return json({ error: 'That sound file is too large.' }, 413);
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > SOUND_MAX_BYTES) { await reader.cancel(); return json({ error: 'That sound file is too large.' }, 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) { bytes.set(c, off); off += c.byteLength; }
    const mime = sniffAudio(bytes);
    if (!mime) return json({ error: 'That file is not audio, so it was discarded.' }, 502);
    return new Response(bytes, { status: 200, headers: { 'content-type': mime, 'content-length': String(size), 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
  }
  return json({ error: 'The sound could not be downloaded.' }, 502);
}
