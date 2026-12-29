# CLAUDE.md — Playground state

Read `../../CLAUDE.md` first. Keep the state contract in `../types/lab.ts`.

## Model attempts

- `lab.ts` starts one request per model. Ignore responses after abort. A full
  rerun creates an experiment. A column rerun replaces one attempt in place.
- `result` belongs to the current attempt. A request error or cancellation
  leaves it null. Keep `previous` for labeled display until a response
  replaces it, including a response reporting parser fallback.
- Metrics, history scores, dataset best scores and comparison deltas use
  current results only. A retained reading must never earn a new score.
- `history.ts` keeps the last finished snapshot while a retry is pending.
  Omit captured prompts everywhere, including inside previous results.

## Prompt controls

The next run reads `config.system_prompt`. Null selects WorkIt's default.
Block whitespace-only overrides before preview, comparison or evaluation.
`promptEdit` keeps the pre-edit value for Discard across inspector tabs.
Column reruns keep the original sampling controls and use the current prompt.
Exercise these paths with `npm run test:e2e -- e2e/reruns.spec.ts` in the frontend.

Persist each attempt's system_prompt override and retain previousPrompt
for a displayed prior reading. Never persist the captured prompt or document
text. Check lib/prompts.ts before changing mixed-prompt warnings.
