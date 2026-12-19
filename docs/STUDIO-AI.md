# Studio AI edit proposals (DeepSeek)

The Studio panel "Propose edits with AI (DeepSeek)" turns a typed request ("make it a vertical short, trim the first clip to 5 seconds, add a title") into a **proposal**. The assistant never edits on its own: the creator reads the numbered plain-language list and presses **Accept**. Applying is separate from **Export** and **Save to my library**, is one undo step, and nothing is exported, saved, uploaded or published.

## Setup
1. Create a DeepSeek API key at https://platform.deepseek.com.
2. In Vercel (Project, Settings, Environment Variables) add:

| Variable | Required | Default | Meaning |
| --- | --- | --- | --- |
| `DEEPSEEK_API_KEY` | yes | none | Server only. Without it the panel says the assistant is not set up. |
| `DEEPSEEK_MODEL` | no | `deepseek-flash` | Model id. DeepSeek's docs list `deepseek-flash` (DeepSeek-V4.1-Flash) and `deepseek-v4-pro`. |
| `DEEPSEEK_BASE_URL` | no | `https://api.deepseek.com` | OpenAI-compatible endpoint, https only. |
| `STUDIO_AI_API_KEY`, `STUDIO_AI_MODEL`, `STUDIO_AI_BASE_URL` | no | none | Use another OpenAI-compatible provider for the planner instead of DeepSeek. All three are needed; they win over `DEEPSEEK_*`. Base URL must be https. |
| `STUDIO_AI_PROVIDER` | no | none | Set to `main` to skip any dedicated provider and use the site's main AI (`AI_API_KEY`). |
| `STUDIO_AI_DAILY_LIMIT` | no | `40` | Proposals per creator per UTC day (max 500). Counted with the existing usage table, needs `SUPABASE_SERVICE_ROLE_KEY`. |

3. Redeploy. Never use a `NEXT_PUBLIC_` prefix; the key must stay on the server. Run `npm run check:secrets` before committing.

Endpoint, auth and JSON mode follow https://api-docs.deepseek.com (`POST {base}/chat/completions`, Bearer key, `response_format: json_object`). The sandbox that built this could not call DeepSeek, so run one real request after setting the key.

## Privacy
- Default: **no media content leaves the browser**. Not files, frames, thumbnails, audio or transcripts, and not file names.
- Sent to the server and DeepSeek: your typed request, and numbers from the timeline (clip ids like `c0`, durations, trim points, volumes, aspect) plus the text of captions already on the timeline.
- The assistant cannot see or hear the video. It does not transcribe, detect silence, beats or scenes. Tell it exact times and words.
- Prompts and responses are not logged. Errors log only an error name.

## Supported operations (versioned JSON, version 1)
`trim_clip`, `split_clip`, `remove_clip`, `reorder_clips`, `set_volume` (0 to 2, video clips only), `set_aspect` (9:16, 1:1, 16:9), `set_look` (one of eight colour looks or `none`), `zoom_clip` (slow push-in, 1.02x to 1.6x), `fade_clip` (fade from or to black, up to 2 s each), `add_text` (caption or title card, up to 120 characters, 8 per proposal). At most 24 operations. Anything else is rejected.

**Colour looks** (warm, cool, cinematic, vivid, black and white, vintage, faded, high contrast) are a fixed table of canvas filters (`src/lib/studio/looks.ts`) drawn over the whole finished frame in the preview and baked into exports. A look is per tab, joins undo and redo, and is not saved in the project file. Browsers without canvas filter support (Safari) show and export the video ungraded.

## Things Studio does without any AI provider
These work with no DeepSeek key, still show a plan first, and run entirely in the browser:
- **Remove silences**: finds stretches of 0.8 s or more that are far quieter than the speech (from the loudness of your own audio) and proposes trims, splits and removals, keeping a short breath of quiet at each cut. At most about eight silences per proposal; ask again for more.
- **Colour looks**: short requests such as "cinematic look" or "black and white".
- **Captions from speech**: after an explicit click, Whisper runs in a browser worker and writes captions on their own track (one undo step). The first run downloads the speech model from Hugging Face, which is the only network use; your audio is never uploaded.

## Safety model
Model output is untrusted data. The server validates every operation against the timeline snapshot (unknown ops, non-finite or out-of-range times, unknown clip ids, oversized text, too many ops) and the browser validates again against the live timeline before applying. A proposal carries a revision hash of the timeline; if the timeline changed, it is rejected as stale ("ask again"). If the editor fails while applying, the single undo step is undone. Requests need same-origin, sign-in, burst and daily limits; at most two model calls per request; 40 s timeout; 24 KB request limit.

## Known limitations
- Only a single row of clips is supported. Timelines with overlay clips, speed changes, gaps or a custom frame size are refused.
- Applying rebuilds the main row, so fades and keyframes on existing clips are dropped.
- Volume affects video clips, not separate music tracks. There is no sound-effect or music library step yet.
- Filler-word removal is not available (it needs word-level timestamps); silence removal is.
- Zoom is a straight push-in on the whole clip; there are no custom keyframes, glow, glitch or LUT effects (the renderer ships only blur).
- Title card means a large caption; there is no dedicated title element.
- The chat editor beside it is a different, offline assistant that applies edits directly.
- No automated accessibility test tooling exists in the repo; the panel was built with labels, `aria-live` status, focus moves and visible focus, and needs a manual screen-reader pass.
- If the provider returns 404 for the model, the shared adapter may try a model the key can list; set `DEEPSEEK_MODEL` explicitly.

## More editing tools that run in the browser (no AI provider needed)

These are plans or actions the creator confirms; none sends media anywhere.

- **Remove the ums and uhs**: transcribes with Whisper in the tab (word timestamps), finds filler sounds, and shows the cuts as a plan to Apply. Needs an explicit click; the first run downloads the model from Hugging Face.
- **Balance the audio**: measures each clip's loudness and proposes volume changes toward the median.
- **Caption styles**: clean, bold, yellow or boxed, with position and words per caption, chosen from the request ("big yellow captions at the top, 3 words").
- **Fade and slow zoom**: short requests such as "fade in and out" or "slow zoom in" become a plan to Apply.
- **Quick edits** (`src/lib/studio/quick-edits.ts`): change the frame (vertical, square, wide), mute or change volume (all clips or "clip 2"), cut the first or last seconds or keep only the first N, remove or move a clip, reverse the order, and add a title, hook, outro, name tag or watermark. The words for any text come from the creator; the Studio never invents them and asks when they are missing. Every quick edit goes through the same validation as an AI proposal and waits for Accept. All 8 colour looks and a "remove the look" tool are in the tools menu.

## Generate a clip (Muapi, optional)

Say "generate a clip of a sunrise over the sea" in the chat. This is the one tool that sends something outside: **the typed description only** (never footage, frames, audio, transcripts or file names) goes to the Muapi video gateway, and only after the creator clicks the button that says so. The clip comes back through PBOS's own server, lands in the media list (not on the timeline), and is labelled AI generated in the chat.

- Set `MUAPI_API_KEY` on the server (Vercel, production and preview). Without it the chat says generation is not set up.
- `STUDIO_GENERATE_DAILY_LIMIT` (default 5) caps clips per creator per day; each costs provider credits. A per-minute limit and the site-wide budget also apply.
- Only two allowlisted models (Seedance 1.0 Lite by default, Pro), 3 to 8 seconds, 16:9, 9:16 or 1:1, always at 480p to keep cost low.
- The server fetches the finished video only from a plain https host, caps it at 80 MB and accepts mp4, webm or QuickTime only. Prompts and results are never logged.
- The request shape follows the MIT-licensed [Open Generative AI](https://github.com/Anil-matcha/Open-Generative-AI) project (submit to `/api/v1/{model}`, poll `/api/v1/predictions/{id}/result`); no code was copied.

## How the two agents work together

PBOS has two agents. The **Agent** (page `/agent`) reads your workspace and plans content, drafts and posts. The **Studio assistant** edits video in your browser. They never share your footage; they pass short notes through links, and you stay in the loop at every step.

- **Agent → Studio:** `plan_edit` picks clips, trims and captions from your library and opens the Studio with that plan loaded; `render_edit` can cut it on the server.
- **Agent → Video tab:** `plan_video` plans a storyboard video; `plan_clip` suggests one AI clip (shot, camera move, mood). The Video tab opens with the description filled in. You agree to send it to the video provider and press Generate. The clip lands in your library labelled AI-generated, and the Agent can then plan an edit, write the caption and set up a post draft.
- **Studio → Agent:** "Hand to the PBOS Agent" in the Studio's tools menu opens `/agent` with a short note in the message box (length, shape, look, whether captions exist, whether any clip is AI generated). It never contains file names, captions or footage. You read it and press send; the Agent writes the caption and a private draft post, which you approve on the Publish page.
- **Both agents know each other.** `src/lib/studio/agent-bridge.ts` holds one shared description. The Agent's prompt gets a "your partner: the Studio agent" section built from the Studio's own tool list, so it tells you which Studio tool does what and offers `plan_edit`. In the other direction, when you ask the Studio for a caption, hashtags, a post, a script, hook ideas or a schedule, it offers to open the Agent with a note about that request (same plain-facts note, never footage) instead of guessing. Speech captions stay with the Studio.

## Instant answers

"How long is my video?" and "How many clips?" are answered from the timeline in the browser, with no AI call and no change to the edit.

## Speed

The agent can change a clip's speed from 0.25x to 4x (`set_speed`): "slow motion", "2x speed", "speed up clip 2 to 3x", "normal speed". The clip's length on the timeline is its source span divided by the speed, so the whole edit gets longer or shorter and captions are checked against the new length. The voice keeps its pitch. A timeline that already has speed changes is still treated as "complex" and left to manual editing.

## Music and sound effects

The agent can add free music or a sound effect (`add_audio`): "add calm lofi music", "add a whoosh sound at 3 seconds". Nothing is chosen until you press Apply: PBOS then searches Openverse (which indexes Freesound and Wikimedia) through `/api/sounds/search`, downloads the best match through `/api/sounds/audio`, and places it on an audio track, trimmed to the end of the video (music 20% volume, effects 80% by default), as one undo step with the rest.

- **Licences:** only CC0 and public-domain sounds are offered, so no credit line is needed in a post. Fewer tracks are available than with CC BY, and music in particular may return nothing for a very specific style: the agent then says so and you can try other words.
- **What leaves your browser:** the short search words only. No video, audio, file names or frames. The sound file is fetched by the PBOS server from an allowlisted host (Freesound, Wikimedia, ccMixter, Internet Archive, Jamendo), size-capped at 15 MB and checked by its bytes.
- **Limits:** Openverse's anonymous limit (about 20 requests a minute and 200 a day) is shared by everyone on the server. Register a free app at Openverse and set `OPENVERSE_CLIENT_ID` and `OPENVERSE_CLIENT_SECRET` for more.
- The Studio's own Sounds panel (which called `/api/sounds/search` before it existed) now works on the same route.

## Blur

"Blur the first 3 seconds" or "blur from 2 to 5 seconds" adds the editor's Blur effect (`add_effect`) over that range. Blur is the only effect the editor's renderer has: its shaders are compiled into the renderer, so more effects (glitch, grain, vignette) need renderer work, not agent work. Colour looks, fades and zoom cover the rest.

## Video models (Muapi) and animating a picture
Models are listed in `src/lib/studio/generate.ts` (the id is the Muapi endpoint name, and only listed ids can be called): Seedance 1.0 Lite and Pro, Wan 2.7, LTX-2 Fast (6, 8 or 10 s, picks its own shape) and HappyWan image-to-video. Each uses the cheapest resolution it offers with sound off. The Video tab shows only each model's valid lengths and shapes. Adding a model means one entry there plus one case in `providerPayload`; check the provider's page for the exact fields first.

- **Agent**: `plan_clip` may suggest a text model; the Video tab opens with it selected. The creator ticks the consent box and presses Generate, so the agent never spends credits.
- **Image-to-video** (HappyWan): the creator picks one of their own library pictures and ticks a second box. The server makes a 10 minute signed link to that one picture and sends it to the provider with the prompt. Only the creator's own images can be linked. No other media is ever sent.

## Assistant context and playbook

The Studio assistant now receives, besides the typed request and the timeline numbers, the creator's niche, positioning, voice and audience notes from their profile (text only, each field clipped, sent as labelled background data). It still never receives media, frames, transcripts, audio or file names. The system prompt carries a short-form/long-form playbook (hook first, shot length, slow zoom on talking heads, call to action, music under speech, one look at a time) and asks for assumptions and at most three questions in `note`. Output budget is 2400 tokens; validation, the 24-operation cap and stale-revision rejection are unchanged.

## Timelines the assistant accepts

The assistant now plans on timelines that contain speed changes (each clip's speed is part of the snapshot, the revision and the length maths; a rebuild keeps it) and on timelines with gaps between clips (a rebuild closes them). It still refuses timelines with overlay video/image clips or a custom frame size, because a rebuild would lose or resize them, and says so in plain words.

## Motion graphics, scene changes and reels

- `add_text` takes an optional `animation` (`fade`, `slide_up`, `pop`). A lower third is a small boxed bottom caption with `slide_up`; a hook title is a large text with `pop`. The motion is opacity, position and scale keyframes on the text element; if the editor refuses them the text stays, just without motion.
- `add_transition` (`clipId`, `seconds` 0.15 to 1) dips through black between a clip and the next one. It is a fade out plus a fade in, not a crossfade: the editor has no overlapping transitions.
- After "Find my best clips" (speech heard in the browser), "Join them into one reel" turns the moments of a single long clip into one reel with dips between them. Nothing is downloaded from any link; you import the file you own.
- `add_shape` (rectangle, ellipse or star; bar/small/medium/large; white, yellow, black or red; optional `fade`, `slide_in`, `grow`, `pop`) adds simple graphics: accent bars under titles, a star or circle on a key word. At most 6 per proposal. Together with animated text these are the motion graphics. The graphic is placed from the canvas size (a scale of 1 is 512 px); the motion is keyframes on the element and is skipped if the editor refuses it.
- Saying "add transitions at the scene changes" runs in the browser: scene cuts are measured from the video on your device, the clips are split there and a dip is placed at each seam. The cut times are not sent to the AI or any server.
- A real crossfade is not offered: it needs overlapping clips on two tracks, which the assistant cannot rebuild safely.
