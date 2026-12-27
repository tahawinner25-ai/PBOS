# Third-party code, assets and services

| What | Licence or note |
|---|---|
| OpenCut editor (`src/opencut`) | MIT, see `src/opencut/LICENSE` |
| IBM Plex Sans, Newsreader (via `next/font`) | SIL Open Font License 1.1 |
| DejaVu Sans Bold | Bitstream Vera licence, see `src/assets/fonts/LICENSE` |
| Landing pictures (`public/landing`) | Screenshots of PBOS's own demo |
| `ffmpeg-static` | **GPL build of FFmpeg.** Used on the server only; ask a lawyer before distributing the app itself |
| Sounds from Openverse | Each result has its own Creative Commons licence; credit the author when the licence asks |

SDKs that send data out: Clerk (sign-in) and Supabase (database). Stripe, PostHog, Plausible, AI and email providers are
called over HTTPS and are listed in the privacy policy. PostHog and Plausible load only after consent.
