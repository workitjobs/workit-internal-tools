# CLAUDE.md — frontend

Read ../CLAUDE.md first. Use React, TypeScript and npm in this folder.
Start `../backend/resume` and `npm run dev` for Vite on 127.0.0.1:5179.
Only rewrite the trusted local development origin. Keep all keys server-side.

## Code map

- `src/App.tsx` wraps lazy pages in a resettable error boundary. Keep
  navigation usable after a Reader page fails. Reload must fetch a fresh
  bundle. See `e2e/page-load.spec.ts` for interrupted imports.
- `src/services/api.ts` maps HTTP calls to `src/types/wire.ts`. Keep UI-only
  types in `types/lab.ts`. `services/documents.ts` renders original files.
  The backend supplies the text used by the reader.
- `store/lab.ts` owns sources, selected models, abort controllers and history.
  Read `src/store/CLAUDE.md` for reruns and persistence. Cancel only stops
  waiting in the browser. `store/evaluations.ts` polls server jobs.
- `features/inspector/PromptTab.tsx` writes edits to the run config immediately.
  Debounce only the preview. Keep the editor mounted during preview requests.
  Exercise prompt edits and rerun history in `e2e/reruns.spec.ts`.
- `lib/outcome.ts` distinguishes timeouts, invalid replies and parser fallback.
  `lib/score.ts` mirrors field matching. `lib/compare.ts` aligns cells, while
  WorkIt's API supplies every score. Check parity in `e2e/scoring.spec.ts`.
- `lib/source.ts` matches displayed dates to their original spelling in PDF,
  DOCX, extracted text and the inspector. Keep this separate from scoring.
  Cover changes in `tests/source.test.ts` and `e2e/resume.spec.ts`.
- `features/playground/` owns the five views. Keep sticky headers, the
  expected column, J/K navigation and source highlighting synchronized with
  `features/inspector/`. Preserve light and dark themes and keyboard access.

## Invariants and checks

Separate parser, AI and combined readings. Label cached replies, backup
models and fallbacks. Never show parser fallback as AI success. Use each
score's own denominator. Without a key show disagreement or coverage only.
Keep uploaded files, object URLs, extracted text and captured user messages
out of local history. Keep all history and fixtures out of Git.

Run `npm ci`, `npm run format:check`, `npm run typecheck` and `npm test`.
After the backend environment exists, `npx playwright install chromium` and
`npm run test:e2e` build and exercise the actual API offline. `npm run build`
writes exclusively to the ignored Python package static directory.

Read `e2e/CLAUDE.md` before changing browser checks. Auto Apply is
isolated in `src/auto/`. Read its CLAUDE.md. Its browser tests
require the local engine and Python Chromium in ../../docs/auto-apply.md.
