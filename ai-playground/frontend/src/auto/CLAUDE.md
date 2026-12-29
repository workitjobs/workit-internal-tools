# Auto Apply UI

Read frontend/CLAUDE.md. The feature is lazy-loaded at #auto-apply.
Keep visual components consistent with Resume Reader. Never seed a dataset,
reply or history. The import dialog examples only populate the editor.

- services/lab.ts loads cases separately from scoring keys and groups batch runs.
  store/lab.ts polls versioned snapshots and owns navigation and settings.
  Keep labels distinct when copying or changing configurations. IDs
  identify columns even when several use the same underlying model.
- features/playground/useColumns.ts aligns questions. lib/score.ts separates
  model decisions, final fields and failures. Keep counts aligned with
  backend/src/workit_lab/auto_apply/scoring.py and tests/auto-apply.test.ts.
- Prior results are for labeled display only. Never rank canceled attempts.
  Without a key show differences and failures. Evidence flags are literal checks.
- lib/fields.ts matches review findings to unique field labels as sent
  to the model. Section prefixes are for display. Keep repeated claims
  highlighted and use the verdict tone in both Compare and Experiments.
- Exercise real HTTP with e2e/auto-apply.spec.ts and e2e/auto-controls.spec.ts.
  Use the offline transport in backend/tests/browser_server.py.

Use the shared header, navigation, theme, formatting and page components.
The hash stores page, case, run, batch and rules visibility. Keep applicant
text and keys out of URLs. Reject navigationRows on test imports. Read them
from the catalog. Also surface refused buttons from the replay, including
a lone forward button. Count each once as critical with a key and as a
review item without one. Preserve field and decision denominators. A normal
ungraded Next advances only the preview. Exclude early stops from rankings.
