# CLAUDE.md — AI Playground

Read ../CLAUDE.md first. The first integration is WorkIt's resume reader.

## Where this folder sits

The developer launches the playground from WorkIt's backend. Keep the
integration here so a developer can test uncommitted changes without
editing WorkIt's source or dependency files.

- `backend/` — Python package, command line, local API and WorkIt adapter.
- `frontend/` — browser UI for inputs, comparisons and evaluation results.

Keep the UI and API in separate projects. Bundle the built UI with the
Python package so running a comparison does not require Node.
