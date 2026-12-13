# PBOS MCP server ("Sign in with PBOS")

Lets Claude, ChatGPT and other MCP apps use a creator's PBOS workspace. The creator adds one address, signs in to PBOS, presses Allow, and can disconnect any time in Settings > Connected apps.

- Server address: `<site>/api/mcp` (streamable HTTP, JSON replies, POST only).
- Discovery: `/.well-known/oauth-protected-resource` (and `/api/mcp` suffixed copy), `/.well-known/oauth-authorization-server`.
- OAuth 2.1: dynamic client registration (`/api/oauth/register`, public clients only), approve screen `/oauth/authorize` (signed-in creators only, exact registered redirect URI, PKCE S256 required), token endpoint `/api/oauth/token` (code and refresh grants; refresh tokens rotate).
- Tokens: 1 hour access (`pbos_at_…`), 30 day refresh (`pbos_rt_…`). Only SHA-256 hashes are stored (migration `0027_oauth_mcp.sql`, service key only, no grants for users).

## What an app can do (`src/lib/mcp/session.ts`)
- Read: `get_overview`, `list_records`, `get_record`, `get_usage`.
- Create private records (logged, undoable on the Agent page): `create_idea`, `write_script`, `add_hook_variants`, `write_draft`, `add_deal`, `add_invoice`.
- Change: `move_deal`, `set_invoice_status`, `set_idea_status`, `schedule_idea`, `update_idea`, `update_deal`, `send_email`, `publish_post` never run. They become pending approval cards the creator presses Approve on in PBOS.
- Not offered: web, email or YouTube search, images, ads, renders, Stripe invoices, Studio or media of any kind.

The same validation as the PBOS Agent applies, including the "no invented figures" check. Limits: 60 requests a minute per creator, 8 creates and 8 queued changes per request, replies capped at 7,000 characters. Prompts and record contents are not logged.

## Adding it
- Claude: Settings > Connectors > Add custom connector > paste the address.
- ChatGPT: Settings > Connectors > Developer mode > add a connector with the address.

Both then open the PBOS approve screen. Nothing here needs a key or an environment variable beyond what PBOS already uses (`SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`).
