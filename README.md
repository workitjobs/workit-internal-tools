# WorkIt Internal Tools

Developer tools for [WorkIt](https://github.com/workitjobs/workit).
The first tool is the AI Playground. It will compare how different models
read the same resume using the code in your local WorkIt checkout.

## Clone

Clone both repos from the same folder. Skip the second command if you
already have WorkIt.

```bash
git clone https://github.com/workitjobs/workit-internal-tools.git
git clone https://github.com/workitjobs/workit.git
```

## Requirements

Backend:

Use Python 3.12 and uv, as in WorkIt's backend.

Frontend:

Use Node 22 and npm to work on the playground UI.

## Env files

For live model calls, follow [WorkIt's env setup](https://github.com/workitjobs/workit#env-files).
Keep the keys in WorkIt. Do not copy them into this repo.

## Local Development

This checkout contains the layout and contributor notes. The playground
has no launch command yet.

To check the resume reader today, run WorkIt's existing scorer from the
folder that holds both repos. This uses saved replies only. On a new
checkout there may be no AI replies to score.

```bash
cd workit/backend
uv sync
uv run python -m app.scripts.reading_score --offline
```

See [the repo layout](docs/architecture.md) for how the playground will
load the reader.
