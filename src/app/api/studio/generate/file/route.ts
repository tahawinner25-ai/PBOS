import { getCreatorContext } from '@/lib/auth';
import { openClipId } from '@/lib/server/clip-id';
import { json, sameOrigin } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { fetchVideo, pollGeneration } from '@/lib/server/studio-generate';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/** Streams a finished generated clip to the signed-in creator. The browser imports it into the timeline; nothing is saved or published here. */
export async function GET(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
  const ctx = await getCreatorContext();
  if (!ctx) return json({ error: 'Sign in to generate clips.' }, 401);
  const id = openClipId(new URL(request.url).searchParams.get('id'), ctx.profile.id);
  if (!id) return json({ error: 'That request id is not valid.' }, 400);
  const burst = rateLimit(`studio-gen-file:${ctx.profile.id}`, 6, 60_000);
  if (!burst.allowed) return json({ error: 'Slow down.' }, 429, { 'Retry-After': String(burst.retryAfterSec) });

  const out = await pollGeneration(id);
  if (out.state !== 'done') return json({ error: 'The clip is not ready.' }, 409);
  const video = await fetchVideo(out.url);
  if (!video.ok) return json({ error: 'The finished clip could not be downloaded. Nothing was added.' }, 502);
  return new Response(video.body, { headers: { 'Content-Type': video.type, ...(video.length ? { 'Content-Length': String(video.length) } : {}), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
