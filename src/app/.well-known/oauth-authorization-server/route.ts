import { siteUrl } from '@/lib/env';
import { SCOPE } from '@/lib/mcp/oauth';
import { jsonCors, preflight } from '@/lib/server/oauth-http';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** RFC 8414 metadata: where an AI app registers, sends the creator to approve, and trades the code for a token. */
export function GET() {
  const base = siteUrl();
  return jsonCors({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [SCOPE],
  }, 200, { 'Cache-Control': 'public, max-age=300' });
}
