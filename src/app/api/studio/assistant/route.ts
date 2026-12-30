import { getCreatorContext } from '@/lib/auth';
import { MAX_REQUEST_CHARS } from '@/lib/studio/edit-proposal';
import { proposeEdit, type AssistantCode } from '@/lib/studio/assistant';
import { GLOBAL_LIMIT_MESSAGE, underGlobalLimit } from '@/lib/server/budget';
import { json, readJsonObject, sameOrigin } from '@/lib/server/http';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { makeStudioLlm, studioAiReady } from '@/lib/server/studio-ai';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 90;

/** Daily proposals per creator (STUDIO_AI_DAILY_LIMIT, default 40). Needs SUPABASE_SERVICE_ROLE_KEY to count them. */
function dailyLimit(): number {
  const n = Number.parseInt(process.env.STUDIO_AI_DAILY_LIMIT ?? '', 10);
  return Number.isFinite(n) && n > 0 && n <= 500 ? n : 40;
}

/** Stores only the outcome (never the request or the timeline) so failures can be counted. Best effort: it never breaks a request. */
async function recordOutcome(admin: ReturnType<typeof createAdminClient>, creatorId: string, outcome: string): Promise<void> {
  if (!admin) return;
  try {
    const { error } = await admin.from('studio_ai_runs').insert({ creator_id: creatorId, outcome });
    if (error) console.error('[api/studio/assistant] outcome log failed:', error.code);
  } catch {
    /* ignore */
  }
}

const STATUS: Record<AssistantCode, number> = {
  bad_request: 400,
  unsupported: 422,
  ai_unavailable: 503,
  rate_limited: 429,
  timeout: 504,
  provider_error: 502,
  bad_response: 502,
  invalid_proposal: 422,
};

/**
 * Turns a creator's written request and a numeric description of their timeline into a validated edit PROPOSAL.
 * It changes nothing: the browser shows the proposal and applies it only when the creator presses Apply.
 * No media is accepted or sent to the model. The words spoken in the video are accepted only when the creator switched
 * that on in the Studio; they are never stored or logged. See src/lib/studio/assistant.ts.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
  const ctx = await getCreatorContext();
  if (!ctx) return json({ error: 'Sign in to use the Studio assistant.' }, 401);

  const body = await readJsonObject(request, 64_000);
  if (body === null) return json({ error: 'The request body must be a small JSON object.' }, 400);
  if (typeof body.request === 'string' && body.request.length > MAX_REQUEST_CHARS * 4) return json({ error: `Keep the request under ${MAX_REQUEST_CHARS} characters.` }, 400);

  const burst = await sharedRateLimit(`studio-ai:${ctx.profile.id}`, 4, 60_000);
  if (!burst.allowed) return json({ error: `Too many requests in a minute. Wait ${burst.retryAfterSec}s.` }, 429, { 'Retry-After': String(burst.retryAfterSec) });
  const hourly = await sharedRateLimit(`studio-ai-hour:${ctx.profile.id}`, 30, 3_600_000);
  if (!hourly.allowed) return json({ error: 'Hourly limit reached for the Studio assistant. Try again later.' }, 429, { 'Retry-After': String(hourly.retryAfterSec) });

  if (!studioAiReady()) {
    return json({ error: 'The AI assistant is not set up on this server yet (no AI key is configured). Editing by hand and the chat editor still work.', code: 'ai_unavailable' }, 503);
  }

  // Daily cap through the shared counter. It is bumped only when the request will really reach the model.
  const admin = createAdminClient();
  if (admin) {
    if (!(await underGlobalLimit(admin))) return json({ error: GLOBAL_LIMIT_MESSAGE }, 429);
    const bumped = await admin.rpc('bump_api_usage', { p_creator: ctx.profile.id, p_provider: 'agent', p_bucket: 'studio', p_day: new Date().toISOString().slice(0, 10), p_units: 1 });
    if (bumped.error) console.error('[api/studio/assistant] usage counter failed:', bumped.error.code);
    else if (Number(bumped.data ?? 0) > dailyLimit()) return json({ error: `You have used today’s ${dailyLimit()} Studio assistant requests. The allowance resets at midnight UTC.` }, 429);
  }

  try {
    const result = await proposeEdit({ request: body.request, snapshot: body.snapshot, speech: body.speech, recent: body.recent, llm: makeStudioLlm(), context: { niche: ctx.profile.niche, positioning: ctx.profile.positioning, voice: ctx.profile.voice, audience: ctx.profile.audience_notes } });
    await recordOutcome(admin, ctx.profile.id, result.ok ? 'ok' : result.code);
    if (!result.ok) return json({ error: result.message, code: result.code }, STATUS[result.code]);
    return json({ proposal: result.proposal, lines: result.lines, seconds: result.seconds });
  } catch (err) {
    // Only the error's type is logged: never the request, the timeline or the key.
    console.error('[api/studio/assistant]', err instanceof Error ? err.name : 'unknown');
    await recordOutcome(admin, ctx.profile.id, 'error');
    return json({ error: 'The assistant could not finish. Nothing was changed. Try again in a moment.' }, 500);
  }
}

export async function GET() {
  return json({ error: 'Use POST.' }, 405, { Allow: 'POST' });
}
