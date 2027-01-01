# Auto Apply

Open [Auto Apply](http://127.0.0.1:7860/#auto-apply) in the same server as Resume Reader.
Import a JSON bundle from **Datasets** or an agent. The server starts empty.
Cases, keys, traces and history live in process memory and survive browser reloads.
Restarting the server clears them. Use synthetic inputs and keep working files under
`.workit-lab/`. Never check local runs or applicant data into Git.

## First run for an agent

Read [the local agent guide](http://127.0.0.1:7860/auto-apply/guide).
The catalog at `GET /auto-apply` links to it. The form stays offline, but
a provider may send data off the machine and charge for requests.

1. Read the catalog. If empty, import a synthetic bundle using the schema below.
2. Send `{"cases":["your-case-id"],"configs":[]}` to `POST /auto-apply/runs`
   with a catalog ID. This runs the rules without contacting a provider.
3. For each returned ID, poll `GET /auto-apply/runs/{id}` until every column
   leaves `running`. Check pause and failure states before retrying.
4. Read `GET /auto-apply/runs/{id}/scores`. Null means no key. Report only
   disagreements and failures or supply a separate key to score existing replies.
5. Share `/#auto-apply?page=playground&run={id}&rules=1` on this server.
   Separate model decisions from final fields, failures and lost page values.

## Setup

Use the WorkIt checkout and launcher from the [README](../README.md).
Auto Apply also needs a local Fill Engine bundle and Python Playwright's browser.
Use a built checkout via `APPLY_FILL_ENGINE` or get the pinned engine separately
from the internal tools root with access to the private repository.

```bash
git clone https://github.com/workitjobs/fill-engine.git .workit-lab/fill-engine
git -C .workit-lab/fill-engine checkout "$(git -C ../workit rev-parse HEAD:autofiller_extension/fill-engine)"
export APPLY_FILL_ENGINE="$PWD/.workit-lab/fill-engine"
PLAYWRIGHT_SKIP_BROWSER_GC=1 ./ai-playground/backend/with-workit python -m playwright install chromium --only-shell
./ai-playground/backend/resume
```

Skip the clone if the checkout exists. The default WorkIt submodule also works
when initialized. The lab refuses to run if Apply selects its downloadable engine.
Use `PLAYWRIGHT_SKIP_BROWSER_GC=1` when installing either browser so the other
Playwright version can keep its own Chromium.

## Agent workflow

The loopback API publishes [the import schema](http://127.0.0.1:7860/auto-apply/tests/schema)
and [interactive API docs](http://127.0.0.1:7860/docs). Use this from the repo root
with an existing local bundle. No provider is used by these commands.

```bash
api=http://127.0.0.1:7860/auto-apply
curl -fsS "$api/tests/schema"
curl -fsS -H 'Content-Type: application/json' --data-binary @.workit-lab/forms.json "$api/tests"
curl -fsS "$api"
```

- Send `{applicants, applications, keys?}`. Applicants may already exist.
  Use new IDs for new cases. Upload keys alongside cases or add one later
  using `PUT /auto-apply/keys/{case}` with the question map as the JSON body.
  Read keys separately with `GET /auto-apply/keys`. Use `PUT /auto-apply/keys/{case}?replace=true`
  or `lab.add_key(case, key, replace=True)` to replace a key explicitly.
  Adding or replacing a key marks existing runs `rescored` without model calls.
  In Datasets, select an application and choose Add key or Replace key.
- A field's `fact` binds it to one profile, résumé or bank fact. Without it
  the Fill Engine plans from profile IDs such as `identity.legal_first_name`.
  For unresolved factual questions, provide `evidence` as the allowed fact IDs.
  An empty list means no facts. Written answers use a textarea and default
  to all facts. Unknowns are for people only. A legacy `saved` mapping is
  accepted for import compatibility and never triggers a fallback.
- Mark send buttons with `sends: true`, including ambiguous wording. Use
  `quirk: "resets_on_next"` to exercise a saved reset. Represent a file by
  its filename only. File contents and employer scripts are never replayed.
- Use a complete question map for each keyed application. Each entry has
  `why`, optional `critical` and an action of `fill`, `ask`, `leave`, `write`
  or `press`. Supply `value` for fill and press. Choice values and alternatives
  must be exact options. Use `write` for textareas. Include a safe `press`
  for each ID in the catalog's `navigationRows`. These server-generated IDs
  identify competing forward buttons, including unsafe alternatives. Omit
  `navigationRows` from imports.
- Optional `application.review` maps field IDs to saved nonempty answers
  for a separate presubmit review. Each model sees the same snapshot.
  The UI links findings by the original question labels. Section names
  appear only in the display. Ambiguous findings stay separate for review.

## Python

Run a script with `./ai-playground/backend/with-workit python path/to/script.py`.
This in-process example uses the rules column only.

```python
import asyncio
import json
from pathlib import Path
from workit_lab import AutoApplyLab

async def main():
    lab = AutoApplyLab()
    try:
        cases = lab.add_tests(json.loads(Path(".workit-lab/forms.json").read_text()))
        run_id = lab.start(cases[:1])["ids"][0]
        await lab.wait(run_id)
        print(lab.scores(run_id))
    finally:
        await lab.close()

asyncio.run(main())
```

For HTTP, send `{"cases":["case-id"],"configs":[]}` to `POST /auto-apply/runs`.
Poll `GET /auto-apply/runs/{id}` for columns and
`GET /auto-apply/runs/{id}/scores` for current-attempt counts or null without a key.
A batch accepts up to 20 cases and returns one run ID per case.
Use `POST /auto-apply/runs/{id}/pause`, `/step`, `/resume`, `/cancel`
or `/retry?column=config-id`. Cancel accepts an optional column.
Pause releases the slot at the next question boundary. In-flight calls
may finish or incur charges. Retrying one column preserves pause. Elapsed
time excludes queued and paused waits. Row `endMs` records answer completion
and `observedMs` records later checks. Final review calls count toward model
time, tokens and failures.

Delete a finished batch from Experiments or `DELETE /auto-apply/batches/{batch}`.
Use `POST /auto-apply/runs/{id}/delete` for a standalone run. Remove related
runs before deleting an application in Datasets or `DELETE /auto-apply/tests/{case}`.
This removes its key and any applicant no longer used. In Python use
`lab.delete_batch(batch)` and `lab.delete_case(case)`. Deleting runs frees
capacity within the 100-run limit.

**Model comparisons may cost money.** Obtain approval before starting or
retrying one. Supply two to four configurations with distinct `id`, display
`label`, configured `model` ID from the catalog, `temperature`, `maxTokens`,
`timeout` in seconds and `retries`. The same model can appear more than once.
The lab always adds a rules baseline. Providers receive the masked prompts.
Each written answer can require planning and writing calls. A review snapshot
adds a separate call. Cost is unavailable.

## Interpretation

The lab reconstructs controls from saved JSON in isolated Chromium. The
browser blocks all requests and submissions. “Source given by test” means
the field's explicit fact binding bypassed independent source selection.
Only fields without this binding exercise planner matching. Replay tests
option choice, filling, navigation choice and read-back against the supplied
form structure. It does not test employer HTML discovery, live widgets or
file processing. A blocked choice stops replay. With a key, a refused send
counts as one critical mistake even when it was the only way forward.
A lone button adds no field or model decision to the score. Without a key
the refusal is flagged for review. A failed call earns no decision credit.
An unmatched option goes to the applicant.

Written checks highlight literal names and numbers for human review and
flag length violations. Names can match allowed fact labels, values or the
job posting. Posting references are marked separately. Unmatched text
requires review and never affects critical counts or ranking. Only keyed
cases contribute to accuracy. Mixed batches have no overall winner.
Rank eligible completed comparisons by fewest critical mistakes, then
most correct final fields. Early stops are ineligible.
Use the inspector to examine the supplied evidence and individual attempts.
A canceled or failed retry keeps the last completed result under `previous`.
The score endpoint counts only the current attempt.
