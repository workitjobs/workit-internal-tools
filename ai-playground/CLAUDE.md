# CLAUDE.md — AI Playground

Read ../CLAUDE.md first. The first integration is WorkIt's Resume Reader.

## Entry points

- `backend/resume` starts the loopback API and serves the compiled UI.
- `backend/with-workit python …` imports `workit_lab` into a process using
  WorkIt's locked dependencies and this tool's isolated environment.
- `build` installs the frontend lockfile, builds the assets, then bundles
  them into a wheel in `backend/dist/`. Node is only used at build time.
- `frontend/` owns the browser UI. `backend/` owns all provider calls.

Keep the projects separate. WorkIt owns extraction, prompt construction,
masking, validation, merging and scores. The lab adds experiment controls
and presentation. Never patch WorkIt globals to apply per-run overrides.
Use the main checkout as-is, including uncommitted Python changes on restart.

## Changes across the boundary

Start with `backend/src/workit_lab/api.py` and `frontend/src/types/wire.ts`.
Keep the headless Python and HTTP paths in sync. Verify both with the
offline tests in the child guides. Never ship fake data or example replies.

## Auto Apply

The same loopback server exposes /auto-apply. Read the local guides in
backend/src/workit_lab/auto_apply and frontend/src/auto. Setup and API
examples live in ../docs/auto-apply.md. Keep replay offline and key-free.
