# Auto Apply UI

Read frontend/CLAUDE.md. The feature is lazy-loaded at #auto-apply.
Keep visual components consistent with Resume Reader. Never seed a dataset,
reply or history. The import dialog examples only populate the editor.

- services/lab.ts loads cases separately from scoring keys and groups batch runs.
  store/lab.ts polls versioned snapshots and owns navigation and settings.
- features/playground/useColumns.ts aligns questions. lib/score.ts separates
  model decisions, final fields and failures. Keep counts aligned with
  backend/src/workit_lab/auto_apply/scoring.py and tests/auto-apply.test.ts.
- Prior results are for labeled display only. Never rank canceled attempts.
  Without a key show differences and failures. Evidence flags are literal checks.
- Exercise real HTTP with e2e/auto-apply.spec.ts and tests/browser_server.py.
  Use only the offline transport. Test additions belong outside src.

Use the shared header, navigation, theme, formatting and page components.
The hash stores page, case, run, batch and rules visibility. Keep applicant
text and keys out of URLs. Consume navigationRows from the catalog.
Count only keyed cases for accuracy. Exclude early stops from rankings.
