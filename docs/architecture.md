# Repo layout

Each tool owns its dependencies, build and runtime. The first tool lives
under `ai-playground/`. Its Python package serves the compiled UI and
exposes the same reader to scripts.

```mermaid
flowchart LR
    browser[React playground] --> api[Local FastAPI server]
    agent[Agent or script] --> client[LabClient]
    client --> api
    agent --> lab[ResumeLab]
    api --> lab
    lab --> runner[ResumeReader adapter]
    lab --> jobs[Dataset jobs]
    jobs --> runner
    runner -. imports .-> reader[WorkIt reader and scorer]
    reader -. selected models only .-> provider[Provider]
```

## One comparison

1. `GET /resume` lists the current checkout, presets, configured status,
   optional rates, built-in cases and session tests. Git metadata describes
   the WorkIt checkout at process startup. Restart after Python changes.
2. `POST /resume/preview` takes a case ID or a document. WorkIt extracts
   the text. Only keyed cases return expected values. The browser uses
   the original document for PDF highlighting or a simplified DOCX view.
3. `POST /resume/compare` without models runs the parser. With models the
   browser sends a separate concurrent request for each column. Each
   request performs its own extraction and can be retried independently.
   In one Python or HTTP call, multiple models run sequentially on one
   extraction. Browser cancellation stops waiting. A provider may still
   finish and bill a request already sent.
4. WorkIt's `reading_score.read_three` supplies the parser, AI and combined
   readings. The adapter applies controls to a single call and records the
   masked prompt, attempts and trace. It never invokes WorkIt's database,
   upload handler or disk cache. A backup model may supply an AI reply.
   A parser fallback always counts as a failed AI reading.
5. WorkIt scores each reading separately when a key exists. The browser
   aligns fields with the matching rules in `frontend/src/lib/score.ts`.
   The browser tests compare those alignments with WorkIt's field totals.
   Unkeyed documents show differences and coverage.

## Runtime state

| Owner | Contents | Lifetime |
| --- | --- | --- |
| WorkIt checkout | Python code, provider settings and synthetic reading set | Read only |
| Lab process | Up to 20 session tests, 64 cached replies and 8 evaluations with full readings | Until deleted, evicted or restarted |
| Browser tab | Selected file, extracted text, preview and captured messages | Until replaced or reloaded |
| Browser local storage | Up to 20 completed comparisons, 8 evaluation summaries and theme | Per origin, across reloads |

Saved comparisons contain expected values, extracted fields, model replies,
control settings and any custom system prompt. They exclude the original
file, full extracted text and captured prompt messages. File content
identifies an upload locally so reselecting it reconnects its history.
Delete saved runs in History or Settings. Delete evaluations in Experiments.
Deleting a test drops its server readings and clears the reply cache.
Browser copies remain independent.

Only expose this API on loopback. The server checks the host and browser
origin. There is no user authentication. Local processes can read session
data and initiate paid runs. Use synthetic documents. See the
[agent guide](resume-agent.md) for the HTTP and Python contracts.
