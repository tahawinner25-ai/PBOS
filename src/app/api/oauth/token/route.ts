import { handleTokenRequest } from '@/lib/mcp/oauth';
import { oauthStore } from '@/lib/server/oauth-store';
import { clientIp } from '@/lib/server/http';
import { jsonCors, preflight } from '@/lib/server/oauth-http';
import { sharedRateLimit } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = preflight;

async function readForm(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > 4_000) return null;
    if ((request.headers.get('content-type') ?? '').includes('application/json')) {
      const j: unknown = JSON.parse(text);
      return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
    }
    return Object.fromEntries(new URLSearchParams(text));
  } catch { return null; }
}

/** The token endpoint (RFC 6749 §3.2). Trades an approved code, or a refresh token, for a new access token. */
export async function POST(request: Request) {
  const rl = await sharedRateLimit(`oauth-token:${clientIp(request)}`, 60, 60_000);
  if (!rl.allowed) return jsonCors({ error: 'invalid_request', error_description: 'Too many requests.' }, 429, { 'Retry-After': String(rl.retryAfterSec) });
  const form = await readForm(request);
  if (!form) return jsonCors({ error: 'invalid_request', error_description: 'Send the form fields of a token request.' }, 400);
  const r = await handleTokenRequest(oauthStore, form, Date.now());
  if (!r.ok) return jsonCors({ error: r.error, error_description: r.description }, r.status, { Pragma: 'no-cache' });
  return jsonCors(r.body, 200, { Pragma: 'no-cache' });
}
