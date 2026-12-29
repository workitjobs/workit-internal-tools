# WorkIt Internal Tools

Developer tools for [WorkIt](https://github.com/workitjobs/workit).
The AI Playground compares how different models read a resume or fill a saved application using
the code in your local WorkIt checkout, including uncommitted changes.

## Clone

Clone both repos from the same folder. Skip the second command if you
already have WorkIt.

```bash
git clone https://github.com/workitjobs/workit-internal-tools.git
git clone https://github.com/workitjobs/workit.git
cd workit-internal-tools
```

## Requirements

Use Python 3.12, uv and a POSIX shell. Building the UI from source
also needs Node 22.13+ and npm. The Python wheel includes the built UI.

## Auto Apply

See [Auto Apply setup and agent API](docs/auto-apply.md) for the local Fill Engine,
Chromium, test imports, rules-only replay and model comparisons. Both tools
share the launcher below.

## Env files

For live model calls, follow [WorkIt's env setup](https://github.com/workitjobs/workit#env-files).
Keep provider keys in WorkIt. Set `WORKIT_BACKEND` to the absolute path
of WorkIt's `backend` folder if the repos are in different locations.

## Local Development

Build once, then launch the Resume Reader. Repeat the build after UI changes.
Restart the launcher after changing Python code or provider settings.

```bash
./ai-playground/build
./ai-playground/backend/resume
```

Open [the playground](http://127.0.0.1:7860/). Pick a test case or drop a PDF
or DOCX up to 5 MiB. Run the parser for free or select up to four configured
models. Use **J** and **K** to move between differences. Click a cell to
inspect the source and see what WorkIt kept or dropped.

Cases with answer keys show accuracy. Plain uploads show disagreements.
**Parser fallback** means WorkIt used the parser. Check **Model response**
for the reply and **Metrics** for the scores, timings and token counts.

Set model controls in **Parameters**. Open the inspector to preview or
edit a prompt, trace a run or inspect a missed field. **Datasets** runs
the same selection across cases. **Experiments** shows progress, scores
and saved readings. Cost estimates use WorkIt's optional `MODEL_PRICES`.

Live runs can cost money and send resume text to providers. Use synthetic
documents. Cancel stops waiting in the browser. A provider may still finish
the request. History stores up to 20 results, including model replies, in
this browser. Clear them in **Settings**. Delete dataset results in
**Experiments**. Session tests and the reply cache expire on shutdown.

### Run from Python

No server or UI build is needed. From WorkIt's `backend` folder, run the
following command or replace `python -` and the here-document with
`python path/to/your_script.py`.

```bash
../../workit-internal-tools/ai-playground/backend/with-workit python - <<'PY'
import asyncio
from workit_lab import ResumeLab

lab = ResumeLab()
print(lab.catalog()["models"])
result = asyncio.run(lab.compare(case="01_latex_jakes"))
print(result["parser"]["score"])
PY
```

The wrapper uses WorkIt's locked dependencies in a separate environment
inside this repo. Leave `models` empty for parser-only results. To make
live calls, pass configured IDs such as `models=["gemini", "gpt-oss-20b"]`.

### Use a running playground

See [the agent guide](docs/resume-agent.md) for `LabClient`, answer-key
uploads, prompt controls, evaluation jobs and test cleanup. The [local API](http://127.0.0.1:7860/docs)
also works without the browser UI.

```bash
curl http://127.0.0.1:7860/resume
curl -F case=01_latex_jakes http://127.0.0.1:7860/resume/compare
```

### Use the wheel

`./ai-playground/build` writes a wheel to `ai-playground/backend/dist/`.
For a client-only script, install it in a Python 3.12 environment or use
uv directly. The following command reads the running server's catalog.

```bash
uv run --no-project --python 3.12 --with ai-playground/backend/dist/*.whl \
  python -c 'from workit_lab import LabClient; print(LabClient().catalog()["cases"])'
```

To run the packaged server, use an environment with WorkIt's dependencies
and the wheel installed. Run `workit-lab resume --backend /path/to/workit/backend`.
The wheel includes the UI. It never bundles WorkIt or its cases.

### Frontend changes

With the API running, open [Vite](http://127.0.0.1:5179/) for hot reload.

```bash
cd ai-playground/frontend
npm ci
npm run dev
```

### Tests

Follow the [Auto Apply setup](docs/auto-apply.md) first. From the repo root, run the offline suite. The browser tests use WorkIt's
reader and scorer with a local replacement for the provider transport.

```bash
cd ai-playground/backend
./with-workit python -m unittest discover -s tests
cd ../frontend
npm ci
npm run format:check
npm run typecheck
npm test
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
npm run test:e2e
```
