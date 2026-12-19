import { siteUrl } from '@/lib/env';

export const dynamic = 'force-static';

/**
 * A plain-text description of PBOS for AI agents and crawlers (the llms.txt convention). Public, no account data: it says
 * what the app is, where the machine interface is and what an agent may and may not do.
 */
export function GET() {
  const base = siteUrl();
  const body = `# PBOS

> PBOS is a workspace for content creators: ideas, scripts, a video editor (Studio), publishing, analytics, brand deals and invoices, with AI agents that prepare work and wait for the creator's approval.

## For AI agents

- MCP server (streamable HTTP, JSON-RPC): ${base}/api/mcp
- Sign in: OAuth 2.1 with PKCE (apps such as Claude and ChatGPT do this by themselves; discovery at ${base}/.well-known/oauth-authorization-server/api/mcp), or a personal access token the creator makes in Settings > Connected apps (send it as "Authorization: Bearer pbos_pat_...").
- Tools: read the workspace (overview, records, insights, connected accounts, usage), create private drafts (ideas, scripts, hooks, deals, invoices, video and edit plans), and queue changes.
- Prompts: daily_brief, weekly_plan, hooks_for_idea, repurpose, deal_followups, edit_my_video.
- Changes to existing records, emails and posts are only queued. They happen after the creator presses Approve in PBOS (or confirms in chat if they switched that on). Never state them as done.
- Use only numbers that come from a tool result. Do not send the creator's media or private data anywhere else.

## Docs

- ${base}/security
- ${base}/terms
- ${base}/privacy
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
