# Testing the Resume Reader from an agent

Use synthetic PDFs or DOCX files. Keep any local input, answer keys and
saved replies under the ignored `.workit-lab/` directory. Ask the developer
before sending resume text to a provider. Every example below runs locally
without a provider.

## Attach a key to the running playground

Start `./ai-playground/backend/resume` from the tools repo. Check
`GET /resume` for available cases and `GET /resume/tests/schema` for the
full JSON Schema. A key uses WorkIt's reading_set format. Each entry needs
a section and title. Supply all expected fields for that section. WorkIt
also checks whether unspecified fields were left empty.

```json
{
  "entries": [
    {
      "section": "education",
      "title": "Example University",
      "degree": "B.S.",
      "field_of_study": "Computer Science",
      "end": "2024-05",
      "gpa": 3.8
    }
  ],
  "skills": ["Python", "SQL"]
}
```

Save your key as `.workit-lab/answer.json`. Use dates in `YYYY` or
`YYYY-MM` format. For an ongoing role, set `end` to `"present"`. For a future
graduation, supply an end date and `"expected": true`. A `person` object can
provide WorkIt with a name, email, phone and links for masking. Plain uploads
have no identity record. Never rely on masking to remove all personal data.

```bash
api=http://127.0.0.1:7860/resume
curl -fsS "$api/tests/schema"
curl -fsS -F document=@.workit-lab/sample.pdf \
  -F answer_key=@.workit-lab/answer.json "$api/tests"
```

To try another answer key for an existing case, replace `-F document=…`
with `-F case=01_latex_jakes`. The server makes an independent test and
ignores any path in the key's `file` field. A successful request returns
`{"id":"session-…" }`. Select **Refresh** in the case picker to open the
new test, or pass its ID to the API. Creating a test never calls a model.

```bash
id=session-REPLACE_WITH_RETURNED_ID
curl -fsS -F case="$id" "$api/preview"
curl -fsS -F case="$id" "$api/compare"
curl -fsS -X DELETE "$api/tests/$id"
```

Tests live in the server process until deletion or shutdown. The limit is
20 tests, 5 MiB per document and 512 KiB per key. A deleted test can still
have saved results in browser history. Clear those separately in Settings.

## Use Python

From the tools repo run `./ai-playground/backend/with-workit python your_script.py`.
This command adds `workit_lab` to the Python environment for this process.
`LabClient` connects to a running instance on loopback. It also works in
a separate Python 3.12 environment with the wheel installed.

```python
from workit_lab import LabClient

client = LabClient(port=7860)
test_id = client.add_test(
    document=".workit-lab/sample.pdf",
    answer_key=".workit-lab/answer.json",
)
try:
    result = client.compare(case=test_id)
    print(result["parser"]["score"]["by_field"])
finally:
    client.delete_test(test_id)
```

Keep the test until the developer has finished reviewing it if they need
to open it in the UI. `answer_key` also accepts a dictionary or `AnswerKey`.

For a headless run with no server, import `ResumeLab`. The wrapper selects
the checkout. Elsewhere pass `ResumeLab("/path/to/workit/backend")` with
WorkIt's dependencies available. Its tests belong to the current process.

```python
import asyncio
from workit_lab import ResumeLab

async def check():
    lab = ResumeLab()
    test_id = await lab.add_test(
        document=".workit-lab/sample.pdf", answer_key=".workit-lab/answer.json"
    )
    return await lab.compare(case=test_id)

print(asyncio.run(check())["parser"]["score"])
```

## Interpret the result

- `parser` is the rule-based reading. `runs` is empty unless models were selected.
- `fallback: true` means the parser supplied the saved reading. Exclude that
  model from AI success counts, even if a reply exists. Inspect `reason`
  and `attempts`. A final `interrupted` attempt can mean a timeout.
- A null `score` means no answer key. Use each reading's own `right` and
  `total`, then inspect `by_field` and `misses`. Skills are counted separately.
- To run a live comparison after authorization, pass `models=[...]` with
  configured IDs from `catalog()` or repeat the `models` form field.
  Each request runs the listed IDs in order. The UI sends parallel requests.

## Preview a prompt and choose settings

`POST /resume/prompt` returns the masked system and user messages,
response schema, model parameters and overall time limit without a
provider call. Pass the same `config` JSON string to `/prompt` and
`/compare`. Use `GET /resume/config/schema` for the current constraints.

```bash
curl -fsS -F case=01_latex_jakes \
  -F 'config={"temperature":0.2,"max_tokens":2048}' "$api/prompt"
```

In Python, pass a dictionary or a `RunConfig` to `prompt` and `compare`.
These options also apply to dataset jobs.

| Option | Behavior |
| --- | --- |
| `temperature` | 0 to 2, defaults to WorkIt's temperature |
| `max_tokens` | Output limit of 1 to 65,536 tokens, unset by default |
| `timeout` | 1 to 30 seconds per attempt, otherwise WorkIt's adaptive wait |
| `retries` | 0 to 2 extra tries after an unavailable response, default 0 |
| `fallback_model` | Optional configured preset ID to try after the primary |
| `system_prompt` | Optional replacement for this run, up to 32,768 characters |
| `cache` | `"fresh"` by default. `"cached"` allows a matching reply to be reused |

WorkIt's overall timeout still applies across attempts. Retries, fallback
models and cache misses can incur charges. Successful replies populate a
64-entry in-memory cache. Reuse requires the same preset, masked messages,
schema and settings. `DELETE /resume/cache` or `client.clear_cache()` clears it.

For a completed comparison, inspect `run.prompt` for the messages used,
`run.trace` for the measured stages and `run.answered_by` for the answering
model. A cached reply incurs no new provider request. Other costs are
estimates based on recorded token counts and WorkIt's `MODEL_PRICES`
mapping of model names to input and output USD per million tokens.
An unknown cost is `null`. The `git` object describes the checkout when
the server started. Missing Git metadata is `null`.

## Run an evaluation after approval

Select explicit cases and configured models from `client.catalog()`.
Confirm the selection, prompt and any retries with the developer before
calling a provider. A fresh job can send one request per case and model,
plus any extra attempts. Do not repeat a submitted job to poll progress.

| HTTP under `/resume/evaluations` | `LabClient` method |
| --- | --- |
| `POST` with `{"cases":[…],"models":[…],"config":{…}}` | `start_evaluation(cases=…, models=…, config=…)` |
| `GET` | `evaluations()` |
| `GET /{id}` | `evaluation(id)` |
| `GET /{id}/cases/{case}` | `evaluation_case(id, case)` |
| `POST /{id}/cancel` | `cancel_evaluation(id)` |
| `POST /{id}/retry` | `retry_evaluation(id)` |
| `DELETE /{id}` | `delete_evaluation(id)` |

The server accepts one active job with up to 100 distinct cases and four
configured models. Two comparisons run at a time. Poll the returned `id`
until `state` is `done` or `canceled`. Check each item's `status` even if
the job finished. The section totals count failed AI readings as empty.
The individual `ai` score remains null on failure. A retry skips successful
items. Cancellation cannot undo work a provider has already accepted.

Fetching a case reopens the saved readings without running the models.
Only the last eight jobs remain on the server. Restarting it drops all
jobs, session tests and replies. In-process callers can instead use
`await lab.evaluate(cases=…, models=…, config=…)` to wait for a summary,
then `lab.evaluations.get(summary["id"]).case_results(case)` for a case.
