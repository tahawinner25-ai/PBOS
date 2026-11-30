# Studio AI edit proposals (DeepSeek)

The Studio panel "Propose edits with AI (DeepSeek)" turns a typed request ("make it a vertical short, trim the first clip to 5 seconds, add a title") into a **proposal**. The assistant never edits on its own: the creator reads the numbered plain-language list and presses **Apply edits**. Applying is separate from **Export** and **Save to my library**, is one undo step, and nothing is exported, saved, uploaded or published.

## Setup
1. Create a DeepSeek API key at https://platform.deepseek.com.
2. In Vercel (Project, Settings, Environment Variables) add:

| Variable | Required | Default | Meaning |
| --- | --- | --- | --- |
| `DEEPSEEK_API_KEY` | yes | none | Server only. Without it the panel says the assistant is not set up. |
| `DEEPSEEK_MODEL` | no | `deepseek-flash` | Model id. DeepSeek's docs list `deepseek-flash` (DeepSeek-V4.1-Flash) and `deepseek-v4-pro`. |
| `DEEPSEEK_BASE_URL` | no | `https://api.deepseek.com` | OpenAI-compatible endpoint, https only. |
| `STUDIO_AI_DAILY_LIMIT` | no | `40` | Proposals per creator per UTC day (max 500). Counted with the existing usage table, needs `SUPABASE_SERVICE_ROLE_KEY`. |

3. Redeploy. Never use a `NEXT_PUBLIC_` prefix; the key must stay on the server. Run `npm run check:secrets` before committing.

Endpoint, auth and JSON mode follow https://api-docs.deepseek.com (`POST {base}/chat/completions`, Bearer key, `response_format: json_object`). The sandbox that built this could not call DeepSeek, so run one real request after setting the key.

## Privacy
- Default: **no media content leaves the browser**. Not files, frames, thumbnails, audio or transcripts, and not file names.
- Sent to the server and DeepSeek: your typed request, and numbers from the timeline (clip ids like `c0`, durations, trim points, volumes, aspect) plus the text of captions already on the timeline.
- The assistant cannot see or hear the video. It does not transcribe, detect silence, beats or scenes. Tell it exact times and words.
- Prompts and responses are not logged. Errors log only an error name.

## Supported operations (versioned JSON, version 1)
`trim_clip`, `split_clip`, `remove_clip`, `reorder_clips`, `set_volume` (0 to 2, video clips only), `set_aspect` (9:16, 1:1, 16:9), `add_text` (caption or title card, up to 120 characters, 8 per proposal). At most 24 operations. Anything else is rejected.

## Safety model
Model output is untrusted data. The server validates every operation against the timeline snapshot (unknown ops, non-finite or out-of-range times, unknown clip ids, oversized text, too many ops) and the browser validates again against the live timeline before applying. A proposal carries a revision hash of the timeline; if the timeline changed, it is rejected as stale ("ask again"). If the editor fails while applying, the single undo step is undone. Requests need same-origin, sign-in, burst and daily limits; at most two model calls per request; 40 s timeout; 24 KB request limit.

## Known limitations
- Only a single row of clips is supported. Timelines with overlay clips, speed changes, gaps or a custom frame size are refused.
- Applying rebuilds the main row, so fades and keyframes on existing clips are dropped.
- Volume affects video clips, not separate music tracks.
- Title card means a large caption; there is no dedicated title element.
- The chat editor beside it is a different, offline assistant that applies edits directly.
- No automated accessibility test tooling exists in the repo; the panel was built with labels, `aria-live` status, focus moves and visible focus, and needs a manual screen-reader pass.
- If the provider returns 404 for the model, the shared adapter may try a model the key can list; set `DEEPSEEK_MODEL` explicitly.
