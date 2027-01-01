# CLAUDE.md — browser tests

Read ../CLAUDE.md. Run `npm run test:e2e` from frontend. Playwright builds
the UI and starts backend/tests/browser_server.py on 127.0.0.1:17862.
It uses the real API and a local provider double. Keep the browser suite
separate from developer sessions, real providers and employer sites.

- Import `test` and `expect` from ./lab. Browser diagnostics attach page
  errors, failed requests and HTTP errors to the Playwright report. A test
  with an uncaught page error must fail. Check the retained trace on failure.
- Use synthetic test IDs and data. Browser contexts are isolated. The API
  session is shared across tests. Keep traces and downloads out of Git.
- auto-apply.spec.ts covers replay and scoring. auto-controls.spec.ts checks
  imports, model settings, keyboard controls and the form preview.
- resume.spec.ts and reader-controls.spec.ts cover documents and comparison.
  Use reruns.spec.ts for recovery, prompt edits and history. scoring.spec.ts
  checks the standard reading set. page-load.spec.ts rejects lazy imports.

To repeat the intermittent page-load scenario after a build, run
`npx playwright test e2e/auto-apply.spec.ts -g "keyless drafts" --repeat-each=30`.
Expect the same results without automatic retries.
