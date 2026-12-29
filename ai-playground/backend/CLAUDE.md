# CLAUDE.md — backend

Read ../CLAUDE.md first. Use uv and Python 3.12 here. Set `WORKIT_BACKEND`
to an absolute backend path for a non-sibling checkout. Run `./resume` to
start the API on 127.0.0.1:7860. Restart to load Python or provider changes.

## Code map

- `src/workit_lab/reader.py` is the Resume Reader runtime WorkIt import boundary.
  Check upstream signatures in `load`. Use `app.scripts.reading_score` for
  extraction, all three readings and scoring. Skip database and upload routes.
- `lab.py` is the in-process `ResumeLab`. `api.py` and `client.py` expose it
  over loopback. Preserve origin and host checks and avoid returning secrets.
- `cases.py` validates tests and holds their files in memory. Resolve only
  catalog IDs. Treat all submitted names, paths and JSON as untrusted.
- `config.py` validates parameters and reads Git metadata. `model.py` applies
  overrides to one call, captures prompts and caches successful replies.
  `trace.py` reports actual timing boundaries. Never invent finer timings.
- `evaluations.py` owns in-memory jobs. Polling or drilling into results must
  never invoke a model. Bound concurrency and retry only unfinished cells.

Auto Apply lives in `src/workit_lab/auto_apply/`. Read its CLAUDE.md first.
Install the local Fill Engine and Chromium per ../../docs/auto-apply.md.

## Offline checks

Run `./with-workit python -m unittest discover -s tests` here. The browser
suite uses `tests/browser_server.py`, which replaces the provider transport
and uses only loopback test endpoints. Keep test doubles outside `src/`.
Never write WorkIt's reading cache. Confirm the frontend contract and update
`../../docs/resume-agent.md` after changing inputs or return values.
