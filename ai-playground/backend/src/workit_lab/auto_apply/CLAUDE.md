# Auto Apply backend

Read backend/CLAUDE.md. Run the offline suite with the local engine and
Chromium installed as described in docs/auto-apply.md.

- schema.py validates declarative cases. Keys are separate. Only scoring.py
  and the key endpoints need expected values. Keep unknowns out of prompts.
- replay.py imports the sibling apply-agent and owns isolated sync Playwright
  workers. Use an offline context, deny every request and allow only escaped
  controls and trusted local handlers. Never load URLs or resolve applicant files.
- provider.py builds WorkIt prompt kinds and calls a single configured Scout
  endpoint. Capture masked messages and validated replies. Keep costs unavailable.
  Check draft claims against both labels and values of the facts supplied for
  that question. Keep excluded facts and answer keys out of evidence checks.
  Strip only known clause openers. Flag unsupported names in any position
  for review. Keep literal claims in reading order, including duplicates.
- __init__.py owns the async jobs. Publish snapshots on the event loop.
  Each attempt owns its stop signal. Keep completed results across retries.
- routes.py exposes the same jobs to local agents. Update the agent guide,
  tests/test_auto_apply.py and frontend/src/auto/types.ts together.
- Mark posting matches separately. Literal review flags never rank models.
- Application.navigation_rows owns scored navigation IDs. Validate keys on
  the server. A refused send is critical once on a keyed application,
  even with only one forward button. It adds no unkeyed field or model
  decision to either denominator. Keep scoring.py aligned with the UI's
  auto/lib/score.ts. Use tests/auto-score.json in both scorer suites.
- Release the active slot while paused. Keep answer endMs separate from
  later observedMs. Retry must respect pause.
