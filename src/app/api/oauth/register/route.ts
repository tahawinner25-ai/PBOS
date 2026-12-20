import { validateRegistration } from '@/lib/mcp/oauth';
import { registerClient } from '@/lib/server/oauth-store';
import { clientIp, readJsonObject } from '@/lib/server/http';
import { jsonCors, preflight } from '@/lib/server/oauth-http';
import { sharedRateLimit } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = preflight;

/** RFC 7591 dynamic client registration, public clients only. Registering grants nothing: the creator still has to approve. */
export async function POST(request: Request) {
  const rl = await sharedRateLimit(`oauth-register:${clientIp(request)}`, 10, 3_600_000);
  if (!rl.allowed) return jsonCors({ error: 'invalid_client_metadata', error_description: 'Too many registrations. Try again later.' }, 429, { 'Retry-After': String(rl.retryAfterSec) });
  const body = await readJsonObject(request, 8_000);
  if (body === null) return jsonCors({ error: 'invalid_client_metadata', error_description: 'Send a small JSON object.' }, 400);
  const v = validateRegistration(body);
  if (!v.ok) return jsonCors({ error: v.error, error_description: v.description }, 400);
  const id = await registerClient(v.value.name, v.value.redirectUris);
  if (!id) return jsonCors({ error: 'server_error', error_description: 'Could not register. Try again.' }, 500);
  return jsonCors({
    client_id: id, client_name: v.value.name, redirect_uris: v.value.redirectUris, grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'], token_endpoint_auth_method: 'none', client_id_issued_at: Math.floor(Date.now() / 1000),
  }, 201);
}
