import { getCreatorContext } from '@/lib/auth';
import { checkGenerateRequest } from '@/lib/studio/generate';
import { openClipId, sealClipId } from '@/lib/server/clip-id';
import { GLOBAL_LIMIT_MESSAGE, underGlobalLimit } from '@/lib/server/budget';
import { json, readJsonObject, sameOrigin } from '@/lib/server/http';
import { rateLimit, sharedRateLimit } from '@/lib/server/rate-limit';
import { aiBudgetBlock } from '@/lib/server/ai-budget';
import { explainAiError } from '@/lib/agent/ai-errors';
import { generateDailyLimit, generateReady, imageLinkFor, pollGeneration, submitGeneration } from '@/lib/server/studio-generate';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * Starts generating a short clip from a typed prompt. The prompt is sent to the video provider (Muapi), so the
 * browser must send `consent: true`, which the chat sets only after the creator clicks the button that says so.
 * No timeline media is accepted. The provider key stays on the server and neither prompts nor results are logged.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
  const ctx = await getCreatorContext();
  if (!ctx) return json({ error: 'Sign in to generate clips.' }, 401);
  if (!generateReady()) return json({ error: 'Clip generation is not set up on this server yet (no video provider key is configured). Editing still works.', code: 'generate_unavailable' }, 503);

  const body = await readJsonObject(request, 4_000);
  if (body === null) return json({ error: 'The request body must be a small JSON object.' }, 400);
  if (body.consent !== true) return json({ error: 'Confirm that the description may be sent to the video provider.', code: 'consent_required' }, 400);
  const checked = checkGenerateRequest(body);
  if (!checked.ok) return json({ error: checked.error }, 400);
  // Starting from a picture sends that picture (not only text) to the provider, so it needs its own agreement.
  if (checked.request.imageAssetId && body.consentImage !== true) return json({ error: 'Confirm that the chosen picture may be sent to the video provider.', code: 'consent_required' }, 400);

  const burst = await sharedRateLimit(`studio-gen:${ctx.profile.id}`, 2, 60_000);
  if (!burst.allowed) return json({ error: `Too many requests in a minute. Wait ${burst.retryAfterSec}s.` }, 429, { 'Retry-After': String(burst.retryAfterSec) });

  const admin = createAdminClient();
  if (admin) {
    if (!(await underGlobalLimit(admin))) return json({ error: GLOBAL_LIMIT_MESSAGE }, 429);
    const bumped = await admin.rpc('bump_api_usage', { p_creator: ctx.profile.id, p_provider: 'agent', p_bucket: 'studio-generate', p_day: new Date().toISOString().slice(0, 10), p_units: 1 });
    if (bumped.error) console.error('[api/studio/generate] usage counter failed:', bumped.error.code);
    else if (Number(bumped.data ?? 0) > generateDailyLimit()) return json({ error: `You have used today’s ${generateDailyLimit()} generated clips. The allowance resets at midnight UTC.` }, 429);
  }

  let imageUrl: string | undefined;
  if (checked.request.imageAssetId) {
    if (!admin) return json({ error: 'File storage is not set up on this server.' }, 503);
    const link = await imageLinkFor(admin, ctx.profile.id, checked.request.imageAssetId);
    if (!link) return json({ error: 'That picture was not found in your library.' }, 400);
    imageUrl = link;
  }
  const blocked = await aiBudgetBlock();
  if (blocked) return json({ error: explainAiError(blocked) }, 429);
  const started = await submitGeneration(checked.request, imageUrl);
  if (!started.ok) {
    if (started.code === 'no_credits' || started.code === 'unauthorized') {
      // Creators get a calm message; the owner's cause is in the server log and on /founder. Generation is paused for a while.
      console.error(`[generate] provider ${started.code}: generation paused. The owner must add credits or fix the key at the provider.`);
      return json({ error: 'Clip generation is switched off right now. Editing and everything else still works.', code: 'generate_unavailable' }, 503);
    }
    const msg = started.code === 'timeout' ? 'The video provider took too long to answer. Try again.' : started.code === 'rejected' ? 'The video provider did not accept this model or these settings. Try another model, and tell the site owner if it keeps happening.' : 'The video provider could not start this clip. Nothing was added.';
    return json({ error: msg, code: started.code }, 502);
  }
  const sealed = sealClipId(started.id, ctx.profile.id);
  if (!sealed) return json({ error: 'Clip generation is not set up on this server.' }, 503);
  return json({ id: sealed });
}

/** Status of a started clip: running, done or failed. The video itself comes from /api/studio/generate/file. */
export async function GET(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
  const ctx = await getCreatorContext();
  if (!ctx) return json({ error: 'Sign in to generate clips.' }, 401);
  const id = openClipId(new URL(request.url).searchParams.get('id'), ctx.profile.id);
  if (!id) return json({ error: 'That request id is not valid.' }, 400);
  const burst = rateLimit(`studio-gen-poll:${ctx.profile.id}`, 40, 60_000);
  if (!burst.allowed) return json({ error: 'Slow down.' }, 429, { 'Retry-After': String(burst.retryAfterSec) });
  const out = await pollGeneration(id);
  return json(out.state === 'done' ? { state: 'done' } : out);
}
