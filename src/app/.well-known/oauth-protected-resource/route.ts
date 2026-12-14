import { siteUrl } from '@/lib/env';
import { SCOPE } from '@/lib/mcp/oauth';
import { jsonCors, preflight } from '@/lib/server/oauth-http';

export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** RFC 9728: the MCP server is the protected resource; PBOS itself is its authorization server. */
export function GET() {
  const base = siteUrl();
  return jsonCors({ resource: `${base}/api/mcp`, authorization_servers: [base], bearer_methods_supported: ['header'], scopes_supported: [SCOPE], resource_name: 'PBOS' }, 200, { 'Cache-Control': 'public, max-age=300' });
}
