# Repo layout

Each tool owns its dependencies and runs independently.

```mermaid
flowchart TD
    root[workit-internal-tools] --> lab[ai-playground]
    root --> docs[docs]
    root -.-> next[Future tools]
    lab --> ui[frontend]
    lab --> api[backend]
    api --> adapter[WorkIt adapter]
    adapter -. imports at runtime .-> reader[workit/backend • resume reader and scorer]
```

## One comparison

The local API extracts the document once. The adapter runs the same text,
links and identity through WorkIt's reader for each selected model.
The scorer compares the three readings with the answer key when available.
The API returns field scores, misses and fallback reasons. The browser UI is planned.

WorkIt owns the prompts, parser, checks and scoring rules. The playground
owns the model selection, execution and comparison views.
