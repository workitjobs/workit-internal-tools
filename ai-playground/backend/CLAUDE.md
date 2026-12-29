# CLAUDE.md — backend

Read ../CLAUDE.md first. Keep Python tooling here. Use uv and Python 3.12.

## Resume reading

Load the local WorkIt checkout in the execution worker. Reuse
`app.scripts.reading_score` for extraction, the three readings and scoring.
Keep WorkIt imports in the adapter. Check its signatures on startup.

Pass one model per comparison. Report parser fallback separately from
model success. Keep caches local to the playground. Skip upload routes
and database writes. Use fake model replies in automated tests.
