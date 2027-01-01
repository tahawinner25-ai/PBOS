import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isRequestId } from '@/lib/studio/generate';

/**
 * The video provider's request id, bound to the creator who started the clip, so one account cannot check or download
 * another's. The browser only ever holds the sealed form: "<provider id>.<signature>".
 */
function sign(id: string, creatorId: string): string | null {
  const key = process.env.OAUTH_STATE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.CLERK_SECRET_KEY;
  return key ? createHmac('sha256', key).update(`clip:${creatorId}:${id}`).digest('base64url').slice(0, 32) : null;
}

export function sealClipId(id: string, creatorId: string): string | null {
  const sig = sign(id, creatorId);
  return sig ? `${id}.${sig}` : null;
}

/** The provider id, or null when the value is malformed or was sealed for someone else. */
export function openClipId(value: unknown, creatorId: string): string | null {
  if (typeof value !== 'string' || value.length > 120) return null;
  const [id, sig, extra] = value.split('.');
  const want = isRequestId(id) ? sign(id, creatorId) : null;
  if (!want || !sig || extra !== undefined || sig.length !== want.length) return null;
  return timingSafeEqual(Buffer.from(sig), Buffer.from(want)) ? id! : null;
}
