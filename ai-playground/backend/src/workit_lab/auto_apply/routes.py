from fastapi import APIRouter

from ..cases import LabInputError
from .schema import Bundle, Key, Start


def routes(lab):
    api = APIRouter(prefix="/auto-apply")

    @api.get("")
    async def catalog():
        info = lab.reader.catalog()
        return dict(
            guide="/auto-apply/guide",
            models=info["models"],
            defaults=info["defaults"],
            applications=[
                dict(**a.model_dump(), navigationRows=list(a.navigation_rows))
                for a in lab.cases.values()
            ],
            applicants=list(lab.people.values()),
        )

    @api.get("/guide")
    async def guide():
        """First steps for local agents. See /docs for the full request schemas."""
        return {
            "purpose": "Compare final fields and model decisions on offline saved forms. Nothing is submitted.",
            "base": "/auto-apply",
            "steps": [
                "Read the base endpoint for applications, navigationRows and configured models. Append the paths below to the base.",
                "GET /tests/schema then POST /tests with synthetic applicants and applications. Keep optional keys separate.",
                "Optionally PUT /keys/{case} with one action per field and scored navigation row. Use press for navigation.",
                "POST /runs with the rulesOnly example below, replacing the ID. No model calls.",
                "For each ID in the returned ids array, GET /runs/{id} until no column is running, then GET /runs/{id}/scores.",
            ],
            "schema": "/auto-apply/tests/schema",
            "apiDocs": "/docs",
            "actions": {
                "fill": "Provide value. For a choice use an exact option.",
                "ask": "Needs input from the applicant.",
                "leave": "Blank is intended.",
                "write": "For textareas. Flag length or evidence for review.",
                "press": "Provide a safe button label as value for each navigationRows ID.",
            },
            "key": "Use a JSON object keyed by row ID. Each item needs action and why. Keep keys separate from model inputs.",
            "rulesOnly": {"cases": ["your-case-id"], "configs": []},
            "models": "Only with permission, add 2–4 configs with distinct id, label and model from the catalog. Calls can cost money.",
            "results": "Null scores mean no key. Only compare differences and failures. Decisions exclude rules and failed calls. Draft flags need human review.",
            "recovery": "PUT /keys/{case}?replace=true rescores without rerunning. DELETE /batches/{id} or POST /runs/{id}/delete before DELETE /tests/{case}.",
            "storage": "Session memory only. Restart clears cases, keys and history.",
        }

    @api.delete("/tests/{case}")
    async def delete_case(case: str):
        lab.delete_case(case)
        return case

    @api.delete("/batches/{batch}")
    async def delete_batch(batch: str):
        lab.delete_batch(batch)
        return batch

    @api.get("/tests/schema")
    async def schema():
        return Bundle.model_json_schema()

    @api.post("/tests", status_code=201)
    async def add(bundle: Bundle):
        if len(bundle.model_dump_json().encode()) > 1000000:
            raise LabInputError("Test bundle exceeds 1 MB.", 413)
        return lab.add_tests(bundle)

    @api.get("/keys")
    async def keys():
        return lab.keys

    @api.put("/keys/{case}")
    async def key(case: str, key: Key, replace: bool = False):
        lab.add_key(case, key, replace=replace)
        return case

    @api.post("/runs", status_code=202)
    async def start(body: Start):
        return lab.start(body.cases, body.configs, body.paused)

    @api.get("/runs/{id}/scores")
    async def scores(id: str):
        return lab.scores(id)

    @api.post("/changes")
    async def changes(versions: dict[str, int]):
        """Return only changed runs so polling does not repeatedly transfer finished traces."""
        return dict(
            ids=list(reversed(lab.runs)),
            updated=[r for id, r in lab.runs.items() if versions.get(id) != r["version"]],
        )

    @api.get("/runs")
    async def runs():
        return list(reversed(lab.runs.values()))

    @api.get("/runs/{id}")
    async def progress(id: str):
        if id not in lab.runs:
            raise LabInputError("Unknown run.", 404)
        return lab.runs[id]

    @api.post("/runs/{id}/{action}")
    async def control(id: str, action: str, column: str | None = None):
        lab.control(id, action, column)

    return api
