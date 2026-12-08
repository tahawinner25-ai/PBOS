/**
 * Free music and sound effects for the Studio, from Openverse (api.openverse.org), which indexes Freesound,
 * Wikimedia and others. Pure: parsing, ranking, host checks and the "is this really audio" check live here so they
 * are unit-tested; the two API routes only do the network.
 *
 * Licence rule: ONLY CC0 and public-domain-mark sounds are offered. They need no credit, so a creator can post a
 * video with them without any attribution duty. (CC BY would need a credit line in every post.)
 * Nothing about the creator's video is sent: only the short search words they or the agent chose.
 */

export const SOUND_KINDS = ['music', 'sfx'] as const;
export type SoundKind = (typeof SOUND_KINDS)[number];
export const SOUND_LICENSES = ['cc0', 'pdm'] as const;
export const SOUND_MAX_BYTES = 15 * 1024 * 1024;
export const SOUND_MAX_SECONDS = 600;
export const SOUND_QUERY_MIN = 2;
export const SOUND_QUERY_MAX = 60;
export const OPENVERSE_API = 'https://api.openverse.org/v1';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isSoundId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** A search phrase: letters, numbers, spaces and a few marks. Control and invisible characters are dropped. */
export function cleanSoundQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const s = raw.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g, ' ').replace(/[^\p{L}\p{N}\s'&-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return s.length >= SOUND_QUERY_MIN && s.length <= SOUND_QUERY_MAX ? s : null;
}

/** Hosts a sound file may be downloaded from. Anything else is refused, so the server never fetches an arbitrary address. */
const HOSTS = [/^cdn\.freesound\.org$/, /^freesound\.org$/, /^upload\.wikimedia\.org$/, /^ccmixter\.org$/, /^(?:[a-z0-9-]+\.)*archive\.org$/, /^(?:[a-z0-9-]+\.)*jamendo\.com$/];
export function isAllowedSoundUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  return u.protocol === 'https:' && !u.username && !u.password && (u.port === '' || u.port === '443') && HOSTS.some((h) => h.test(u.hostname));
}

export type Sound = { id: string; title: string; creator: string; license: string; seconds: number; url: string; page: string | null; tags: string[] };

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/** One Openverse audio record → a Sound, or null when it is not safe or usable. */
export function toSound(raw: unknown): Sound | null {
  if (!isRaw(raw) || !isSoundId(raw.id)) return null;
  const license = typeof raw.license === 'string' ? raw.license.toLowerCase() : '';
  if (!(SOUND_LICENSES as readonly string[]).includes(license)) return null;
  if (!isAllowedSoundUrl(raw.url)) return null;
  const ms = typeof raw.duration === 'number' && Number.isFinite(raw.duration) ? raw.duration : 0;
  const seconds = Math.round(ms) / 1000;
  if (seconds < 0.2 || seconds > SOUND_MAX_SECONDS) return null;
  const filetype = typeof raw.filetype === 'string' ? raw.filetype.toLowerCase() : '';
  if (filetype && !['mp3', 'wav', 'ogg', 'flac', 'oga'].includes(filetype)) return null;
  const tags = Array.isArray(raw.tags) ? raw.tags.flatMap((t) => (isRaw(t) && typeof t.name === 'string' ? [text(t.name, 30)] : [])).filter(Boolean).slice(0, 8) : [];
  return {
    id: raw.id.toLowerCase(), title: text(raw.title, 80) || 'Untitled', creator: text(raw.creator, 60), license, seconds, url: raw.url as string,
    page: typeof raw.foreign_landing_url === 'string' && /^https:\/\//.test(raw.foreign_landing_url) ? raw.foreign_landing_url.slice(0, 300) : null, tags,
  };
}

/** Best first: music prefers 30 s to 4 min tracks, effects prefer 0.3 to 6 s. */
export function rankSounds(sounds: Sound[], kind: SoundKind): Sound[] {
  const score = (s: Sound) => {
    if (kind === 'music') return s.seconds >= 30 && s.seconds <= 240 ? 0 : s.seconds > 240 ? 1 : s.seconds >= 10 ? 2 : 3;
    return s.seconds >= 0.3 && s.seconds <= 6 ? 0 : s.seconds <= 12 ? 1 : 2;
  };
  return [...sounds].sort((a, b) => score(a) - score(b));
}

export function parseSearch(body: unknown, kind: SoundKind): Sound[] {
  const results = isRaw(body) && Array.isArray(body.results) ? body.results : [];
  return rankSounds(results.flatMap((r) => { const s = toSound(r); return s ? [s] : []; }), kind);
}

export function searchUrl(query: string, kind: SoundKind, pageSize = 20): string {
  const p = new URLSearchParams({ q: query, license: SOUND_LICENSES.join(','), category: kind === 'music' ? 'music' : 'sound_effect', page_size: String(pageSize) });
  return `${OPENVERSE_API}/audio/?${p.toString()}`;
}

/** Identifies audio by its first bytes (MP3, Ogg, WAV, FLAC). What a server sends is a claim; the bytes are the evidence. */
export function sniffAudio(b: Uint8Array): 'audio/mpeg' | 'audio/ogg' | 'audio/wav' | 'audio/flac' | null {
  if (b.length < 12) return null;
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (at(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (at(0, 'OggS')) return 'audio/ogg';
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'audio/wav';
  if (at(0, 'fLaC')) return 'audio/flac';
  return null;
}

/** Number the existing sound panel expects as an id: a stable 31-bit hash of the uuid. */
export function numericId(id: string): number {
  let h = 0;
  for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

export function audioPath(id: string): string {
  return `/api/sounds/audio?id=${encodeURIComponent(id)}`;
}
