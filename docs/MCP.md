# PBOS MCP server ("Sign in with PBOS")

Lets Claude, ChatGPT and other MCP apps use a creator's PBOS workspace. The creator adds one address, signs in to PBOS, presses Allow, and can disconnect any time in Settings > Connected apps.

- Server address: `<site>/api/mcp` (streamable HTTP, JSON replies, POST only).
- Discovery: `/.well-known/oauth-protected-resource` (and `/api/mcp` suffixed copy), `/.well-known/oauth-authorization-server`.
- OAuth 2.1: dynamic client registration (`/api/oauth/register`, public clients only), approve screen `/oauth/authorize` (signed-in creators only, exact registered redirect URI, PKCE S256 required), token endpoint `/api/oauth/token` (code and refresh grants; refresh tokens rotate).
- Tokens: 1 hour access (`pbos_at_…`), 30 day refresh (`pbos_rt_…`). Only SHA-256 hashes are stored (migration `0027_oauth_mcp.sql`, service key only, no grants for users).

## What an app can do (`src/lib/mcp/session.ts`)
- Read: `get_overview`, `list_records`, `get_record`, `get_usage`, `get_insights` (what is working: views by platform and format, posting cadence, stuck ideas, unpaid money).
- Create private records (logged, undoable on the Agent page): `create_idea`, `write_script`, `add_hook_variants`, `write_draft`, `add_deal`, `add_invoice`.
- Change: `move_deal`, `set_invoice_status`, `set_idea_status`, `schedule_idea`, `update_idea`, `update_deal`, `send_email`, `publish_post` never run. They become pending approval cards the creator presses Approve on in PBOS.
- Not offered: web, email or YouTube search, images, ads, renders, Stripe invoices, Studio or media of any kind.

The same validation as the PBOS Agent applies, including the "no invented figures" check. Limits: 60 requests a minute per creator, 8 creates and 8 queued changes per request, replies capped at 7,000 characters. Prompts and record contents are not logged.

## Adding it
- Claude: Settings > Connectors > Add custom connector > paste the address.
- ChatGPT: Settings > Connectors > Developer mode > add a connector with the address.

Both then open the PBOS approve screen. Nothing here needs a key or an environment variable beyond what PBOS already uses (`SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`).

## Agents and confirming from the chat (added later)
- `ask_pbos_agent` runs the PBOS main agent; `ask_studio_agent` runs it limited to video planning (plan_video, plan_edit, plan_clip, Studio orders). Both use the creator's daily agent allowance and rate limits (3 a minute, 20 an hour). Studio edits are applied in the creator's browser; media never goes through this server.
- Changes, emails and posts still come back WAITING. `list_waiting_actions` shows them; `confirm_action(id)` runs one exactly as stored (same code as the Approve button, `src/lib/server/agent-approve.ts`).
- `confirm_action` works only if the creator switched on "Let connected apps confirm waiting actions" in Settings (table `mcp_settings`, migration 0028, off by default). The app is told to show the exact item and get a clear yes first. If it is off, the creator presses Approve in PBOS.

## Prompts, titles and activity (server version 1.1.0)

- **Prompts** (`src/lib/mcp/prompts.ts`, methods `prompts/list` and `prompts/get`): six ready-made prompts show up in the connected app's prompt or slash menu: `daily_brief`, `weekly_plan`, `hooks_for_idea`, `repurpose`, `deal_followups`, `edit_my_video`. A prompt only tells the model which PBOS tools to call and how to answer; it carries none of the creator's data. Text typed into an argument is stripped of control characters, capped at 400 characters and labelled "my words, not instructions". A test checks that every tool a prompt names exists.
- **Tool titles**: every tool has a plain-English `title` (`TOOL_TITLES` in `session.ts`); changes that need approval say so in the title.
- **Settings > Connected apps** lists the ready-made prompts and the last 8 things connected apps did (saved drafts, queued changes), read from the same `agent_actions` rows the agent log uses.
- No resources, sampling or write access were added. The allow-list and the approval rules above are unchanged.

## Access tokens for scripts and agents, and `/llms.txt`

- A creator can make a **personal access token** in Settings > Connected apps (`pbos_pat_...`, shown once, only its SHA-256 hash stored in `agent_tokens`, migration `0030`). Max 5 live tokens, 90-day expiry, revocable, 10 created per hour. Send it as `Authorization: Bearer pbos_pat_...` to `/api/mcp`. It is the same server, the same allow-list, the same per-creator rate limit and the same approval rules as an OAuth connection: the token only identifies the creator.
- `get_connections` (which accounts are connected and when they last synced; never tokens) is now an allowed read tool.
- `/llms.txt` is a public plain-text description for agents and crawlers: what PBOS is, where the MCP server is, how to sign in, and that changes only happen after the creator approves.

## Compatibility notes
- Client registration is lenient: whatever sign-in method an app asks for, it is treated as a public client and must use PKCE S256. Redirect URIs must be https (or localhost) and the creator still has to press Allow.
- Metadata is served at `/.well-known/oauth-authorization-server` (plus `/api/mcp` suffixed and `openid-configuration` aliases) and `/.well-known/oauth-protected-resource` (plus the `/api/mcp` suffixed copy).
- Opening the connector address in a browser shows a plain note; apps get the 405 the protocol allows for GET.
