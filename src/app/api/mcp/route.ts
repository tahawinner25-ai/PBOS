import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { CreatorContext } from '@/lib/auth';
import { handleRpc } from '@/lib/mcp/protocol';
import { createMcpDeps } from '@/lib/mcp/session';
import { siteUrl } from '@/lib/env';
import { loadAgentData } from '@/lib/server/data';
import { buildRuntimeTools, dataNumbersFor } from '@/lib/server/agent-tools';
import { buildExtras } from '@/lib/server/mcp-extras';
import { createActionStore } from '@/lib/server/agent-log';
import { runAsCreator } from '@/lib/headless-context';
import { looksLikeAgentToken } from '@/lib/agent-token';
import { creatorForAgentToken } from '@/lib/server/agent-tokens';
import { creatorForAccessToken } from '@/lib/server/oauth-store';
import { CORS, preflight } from '@/lib/server/oauth-http';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import type { CreatorProfile } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;
export const OPTIONS = preflight;

/** Only the names and descriptions matter for tools/list; the real tools are built when one is called. */
const LIST_EXTRAS = buildExtras({} as CreatorContext, {} as never, []);
const noStore = { 'Cache-Control': 'no-store', ...CORS };

function unauthorized() {
  return NextResponse.json(
    { error: 'unauthorized', error_description: 'Connect PBOS from your AI app (Sign in with PBOS).' },
    { status: 401, headers: { ...noStore, 'WWW-Authenticate': `Bearer resource_metadata="${siteUrl()}/.well-known/oauth-protected-resource/api/mcp"` } },
  );
}

/** The MCP endpoint (streamable HTTP, JSON replies). One JSON-RPC message per POST. */
export async function POST(request: Request) {
  const auth = request.headers.get('authorization') ?? '';
  // Two kinds of key: an OAuth access token (Claude, ChatGPT) or a personal access token (scripts and headless agents). Same powers.
  const token = /^Bearer\s+(pbos_(?:at|pat)_[A-Za-z0-9_-]{20,200})$/.exec(auth)?.[1];
  if (!token) return unauthorized();
  const creatorId = looksLikeAgentToken(token) ? await creatorForAgentToken(token) : await creatorForAccessToken(token);
  if (!creatorId) return unauthorized();

  const rl = await sharedRateLimit(`mcp:${creatorId}`, 60, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { ...noStore, 'Retry-After': String(rl.retryAfterSec) } });

  let msg: unknown;
  try {
    const text = await request.text();
    if (text.length > 64_000) return NextResponse.json({ error: 'too_large' }, { status: 413, headers: noStore });
    msg = JSON.parse(text);
  } catch {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400, headers: noStore });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'not_configured' }, { status: 503, headers: noStore });
  const prof = await admin.from('creator_profile').select('*').eq('id', creatorId).maybeSingle();
  const profile = prof.data as CreatorProfile | null;
  if (!profile) return unauthorized();
  const ctx = { supabase: admin, user: { id: profile.user_id }, profile } as unknown as CreatorContext;

  const reply = await runAsCreator(ctx, async () => {
    const now = () => new Date();
    // Only load the workspace for calls that can use it; listing tools needs none.
    const method = typeof (msg as { method?: unknown })?.method === 'string' ? (msg as { method: string }).method : '';
    const needsData = method === 'tools/call';
    const data = needsData ? await loadAgentData(ctx.supabase, profile) : null;
    const tools = data ? buildRuntimeTools({ ctx, data, now }) : [];
    const deps = createMcpDeps({
      tools,
      extras: method === 'tools/call' && data ? buildExtras(ctx, data, tools) : LIST_EXTRAS,
      store: createActionStore(ctx.supabase, profile.id),
      runId: randomUUID(),
      now,
      dataNumbers: data ? dataNumbersFor(data, now()) : new Set<number>(),
    });
    return handleRpc(msg, deps);
  });

  if (reply.status === 202) return new NextResponse(null, { status: 202, headers: noStore });
  return NextResponse.json(reply.body, { status: 200, headers: noStore });
}

/** Streamable HTTP lets a server refuse the optional GET stream. */
export function GET(request: Request) {
  // A person pasting the address into a browser gets a plain explanation; apps get the 405 the protocol allows.
  if ((request.headers.get('accept') ?? '').includes('text/html')) {
    return new NextResponse('This is the PBOS connector address. Do not open it in a browser: paste it into Claude (Settings, Connectors, Add custom connector) or ChatGPT (Settings, Connectors, Developer mode).', { status: 200, headers: { ...noStore, 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  return new NextResponse(null, { status: 405, headers: { ...noStore, Allow: 'POST, OPTIONS' } });
}
