import 'server-only';
import { NextResponse } from 'next/server';

/** Public clients call these endpoints from other origins and carry no cookies, so any origin may read them. */
export const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version', 'Access-Control-Max-Age': '86400' } as const;

export function jsonCors(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...CORS, ...extra } });
}
export const preflight = () => new NextResponse(null, { status: 204, headers: CORS });
