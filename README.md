# WorkIt Internal Tools

Developer tools for [WorkIt](https://github.com/workitjobs/workit).
The first tool is the AI Playground. It compares how different models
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

From this repo, start the resume reader API with uv and a POSIX shell.
The launcher uses WorkIt's locked dependencies in a separate environment
under `ai-playground/backend/`. Set `WORKIT_BACKEND` to the absolute path
of your WorkIt backend if the two repos are not side by side.

```bash
./ai-playground/backend/resume
```

Open http://127.0.0.1:7860/docs or try the parser from another terminal.
Leave out `models` to avoid provider calls.

```bash
curl http://127.0.0.1:7860/resume
curl -F case=01_latex_jakes http://127.0.0.1:7860/resume/compare
```

For a live comparison, pick configured IDs from the first command.
Configured means settings are present. It does not test provider access.

```bash
curl -F case=01_latex_jakes -F models=gemini -F models=gpt-oss-20b \
  http://127.0.0.1:7860/resume/compare
```

Replace `-F case=01_latex_jakes` with `-F document=@sample.pdf` for a
PDF or DOCX up to 5 MiB. Only examples have answer keys. Use synthetic
documents for live tests. Selected providers receive resume text and
uploads have no identity record for masking names.

Restart after changing Python code. To run offline tests after launch:

```bash
cd ai-playground/backend
PYTHONPATH=src .venv/bin/python -B -m unittest discover -s tests
```
