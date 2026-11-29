# OpenCut inside PBOS (Studio)

`src/opencut` is the OpenCut editor (<https://github.com/OpenCut-app/opencut-classic>, MIT, see `LICENSE`) vendored into PBOS and mounted on `/studio`.

## What is OpenCut's, what is PBOS's

- Everything except `agent/` is OpenCut's code, with these changes:
  - every `@/` import became `@/opencut/` so it cannot collide with PBOS's own modules
  - `components/providers/editor-provider.tsx`: no project URLs; reopens the last project from this browser
  - `components/editor/editor-header.tsx` and `studio-shell.tsx`: rewritten for PBOS (no OpenCut branding, feedback, themes or onboarding)
  - `core/managers/commands.ts`: `runAsGroup`, so one agent turn undoes as one step
  - `lucide-react` and `tailwind-merge` are imported as `lucide-react-oc` / `tailwind-merge-oc` (npm aliases of OpenCut's newer versions) so PBOS's own copies stay untouched
  - removed: site, changelog, feedback, onboarding, mobile gate, theme toggle
- `agent/` is PBOS's: two agents that edit the OpenCut timeline through `agent/host.ts`.
  - **chat agent** (`studio-agent.ts`, `brain.ts`, `analyze.ts`, `analysis-core.ts`): import video and talk; it analyses footage (scene cuts, motion, audio peaks) and builds the cut.
  - **PBOS agent plans** (`plan-bridge.ts`): `/studio?plan=<id>` loads the edit PBOS's agent planned.

## Styles

OpenCut uses Tailwind 4; PBOS uses Tailwind 3. `tools/studio-css` compiles OpenCut's classes to `public/studio/opencut.css` (run by `npm run dev` / `build`), mapped onto PBOS's design tokens. The page links it only on `/studio`.

## Tests

`tests/studio-agent*.test.ts` cover the agents against a fake editor. The OpenCut UI itself is not unit tested here.
