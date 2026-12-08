import { getCreatorContext } from '@/lib/auth';
import { json } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { openverseFetch } from '@/lib/server/openverse';
import { audioPath, cleanSoundQuery, numericId, parseSearch, searchUrl, type SoundKind } from '@/lib/studio/sounds';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Searches free (CC0 / public domain) music and sound effects. Used by the Studio's sound panel and by the Studio agent.
 * Only the search words leave this server. Results carry a same-origin audio address, never the third party's.
 * Query: q (2 to 60 characters), kind=music|sfx (default sfx).
 */
export async function GET(request: Request) {
  const ctx = await getCreatorContext();
  if (!ctx) return json({ error: 'Sign in to search sounds.' }, 401);
  if (!rateLimit(`sounds:${ctx.user.id}`, 20, 60_000).allowed) return json({ error: 'Too many searches. Wait a minute.' }, 429);
  const url = new URL(request.url);
  const kind: SoundKind = url.searchParams.get('kind') === 'music' || url.searchParams.get('type') === 'music' ? 'music' : 'sfx';
  const q = cleanSoundQuery(url.searchParams.get('q') ?? (kind === 'music' ? 'background music' : 'sound effect'));
  if (!q) return json({ error: 'Use 2 to 60 letters or numbers to search.' }, 400);
  const res = await openverseFetch(searchUrl(q, kind));
  if (!res.ok) return json({ error: res.message }, res.status);
  const sounds = parseSearch(res.body, kind);
  const results = sounds.map((s) => ({
    id: numericId(s.id), uuid: s.id, name: s.title, description: s.tags.join(', '), url: s.page ?? '', previewUrl: audioPath(s.id), downloadUrl: audioPath(s.id),
    duration: s.seconds, filesize: 0, type: 'mp3', channels: 2, bitrate: 0, bitdepth: 0, samplerate: 0, username: s.creator, tags: s.tags, license: s.license,
    created: '', downloads: 0, rating: 0, ratingCount: 0,
  }));
  return json({ results, count: results.length, kind, note: 'Only CC0 and public-domain sounds are listed, so no credit is needed.' });
}
