"""Bounded, in-process dataset jobs. Polling and opening results never start model calls."""

import asyncio
import time
from contextlib import suppress
from copy import deepcopy
from typing import TYPE_CHECKING
from uuid import uuid4

from pydantic import Field

from .cases import LabInputError, StrictModel
from .config import RunConfig

if TYPE_CHECKING:
    from .lab import ResumeLab

KEEP = 8
CONCURRENCY = 2


class EvaluationRequest(StrictModel):
    cases: list[str] = Field(min_length=1, max_length=100)
    models: list[str] = Field(min_length=1, max_length=4)
    config: RunConfig = Field(default_factory=RunConfig)


def now_ms():
    return int(time.time() * 1000)


def outcome(run):
    if not run["fallback"]:
        return "completed"
    if run["reason"] == "timeout" or any(a.get("error") == "interrupted" for a in run["attempts"][-1:]):
        return "timed_out"
    return "parser_fallback" if run["reason"] == "nothing_backed" else "failed"


def counts(reading):
    score = reading["score"]
    return {"right": score["right"], "total": score["total"]}


def summarize(run):
    sections = run["by_section"]
    model_stage = next(stage for stage in run["trace"] if stage["id"] == "model")
    # As in WorkIt's reading_score, a failed AI reading counts as empty in
    # pooled scores. Individual cells still show the failure, never a parser win.
    ai = None if run["fallback"] else counts(run["ai"])
    return {
        "status": outcome(run),
        "ai": ai,
        "combined": counts(run["combined"]),
        "by_section": sections,
        "seconds": model_stage["ms"] / 1000 if ai and not run["cached"] else None,
        "input_tokens": sum(a.get("input_tokens", 0) for a in run["attempts"]),
        "output_tokens": sum(a.get("output_tokens", 0) for a in run["attempts"]),
        "cost_usd": run["cost_usd"],
        "cached": run["cached"],
        "answered_by": run["answered_by"],
        "reason": run["reason"],
    }


class Evaluation:
    def __init__(self, lab: "ResumeLab", request: EvaluationRequest):
        self.lab = lab
        self.id = uuid4().hex
        self.config = request.config
        self.results = {}
        self.task = None
        self.items = {
            f"{case}/{model}": {"case": case, "model": model, "status": "waiting", "attempt": 0}
            for case in request.cases
            for model in request.models
        }
        self.summary = {
            "id": self.id,
            "state": "running",
            "created_at": now_ms(),
            "finished_at": None,
            "cases": request.cases,
            "models": request.models,
            "labels": {m: lab.reader.endpoints[m].model for m in request.models},
            "git": lab.reader.git,
            "config": self.config.model_dump(),
            "items": self.items,
        }

    def snapshot(self):
        return deepcopy(self.summary)

    async def _one(self, key, item, limit):
        async with limit:
            item.update(status="running", attempt=item["attempt"] + 1)
            try:
                result = await self.lab.compare(
                    case=item["case"], models=[item["model"]], config=self.config, sections=True
                )
                run = result["runs"][0]
                item.update(summarize(run))
                self.results[key] = result
            except LabInputError as exc:
                item.update(status="failed", error=str(exc))
            except Exception:
                # Provider and WorkIt exceptions can contain sensitive request details.
                item.update(status="failed", error="Comparison failed. Check the local API.")

    async def _run(self):
        limit = asyncio.Semaphore(CONCURRENCY)
        await asyncio.gather(
            *(
                self._one(key, item, limit)
                for key, item in self.items.items()
                if item["status"] == "waiting"
            )
        )
        self.summary.update(state="done", finished_at=now_ms())

    def start(self):
        self.task = asyncio.create_task(self._run())
        return self.snapshot()

    async def cancel(self):
        if self.summary["state"] == "running":
            self.task.cancel()
            with suppress(asyncio.CancelledError):
                await self.task
            for item in self.items.values():
                if item["status"] in ("running", "waiting"):
                    item["status"] = "canceled"
            self.summary.update(state="canceled", finished_at=now_ms())
        return self.snapshot()

    def retry(self):
        retry = [key for key, item in self.items.items() if item["status"] != "completed"]
        if not retry:
            raise LabInputError("All comparisons completed successfully.", 409)
        for key in retry:
            item = self.items[key]
            self.results.pop(key, None)
            self.items[key] = {k: item[k] for k in ("case", "model", "attempt")} | {"status": "waiting"}
        self.summary.update(state="running", finished_at=None)
        return self.start()

    def case_results(self, case):
        if case not in self.summary["cases"]:
            raise LabInputError("Case is not part of this evaluation.", 404)
        results = [v for k, v in self.results.items() if self.items[k]["case"] == case]
        if not results:
            raise LabInputError("No completed reading for this case.", 404)
        return {
            "parser": results[0]["parser"],
            "runs": [r["runs"][0] for r in results],
            "git": self.summary["git"],
        }


class Evaluations:
    """One running job at a time. A job stores full readings separately from poll responses."""

    def __init__(self, lab: "ResumeLab"):
        self.lab = lab
        self.jobs: dict[str, Evaluation] = {}

    def get(self, id: str) -> Evaluation:
        if id not in self.jobs:
            raise LabInputError("This evaluation is no longer on the server.", 404)
        return self.jobs[id]

    def list(self):
        return [job.snapshot() for job in reversed(self.jobs.values())]

    def _check(self, cases, models, config):
        if any(job.summary["state"] == "running" for job in self.jobs.values()):
            raise LabInputError("Another evaluation is running.", 409)
        if len(set(cases)) != len(cases):
            raise LabInputError("Choose distinct cases.")
        if any(c not in self.lab.reader.cases and c not in self.lab.tests.items for c in cases):
            raise LabInputError("Unknown resume case.", 404)
        self.lab.options(models, config)

    def start(self, *, cases, models, config=None):
        request = EvaluationRequest(cases=cases, models=models, config=RunConfig.parse(config))
        self._check(cases, models, request.config)
        if len(self.jobs) >= KEEP:
            self.jobs.pop(next(iter(self.jobs)))
        job = Evaluation(self.lab, request)
        self.jobs[job.id] = job
        return job.start()

    def retry(self, id: str):
        job = self.get(id)
        self._check(job.summary["cases"], job.summary["models"], job.config)
        return job.retry()

    def remove(self, id: str):
        if self.get(id).summary["state"] == "running":
            raise LabInputError("Cancel the evaluation before deleting it.", 409)
        self.jobs.pop(id)

    def forget_case(self, case):
        affected = [job for job in self.jobs.values() if case in job.summary["cases"]]
        if any(job.summary["state"] == "running" for job in affected):
            raise LabInputError("Cancel the evaluation before deleting its test.", 409)
        for job in affected:
            job.results = {k: v for k, v in job.results.items() if job.items[k]["case"] != case}

    async def close(self):
        for job in self.jobs.values():
            await job.cancel()
