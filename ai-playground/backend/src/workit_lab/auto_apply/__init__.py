"""Session-only Auto Apply catalog and jobs for Python and HTTP."""

import asyncio
import logging
import threading
from copy import deepcopy
from time import monotonic, time
from uuid import uuid4

from pydantic import TypeAdapter

from ..cases import LabInputError
from ..lab import ResumeLab
from . import provider, replay
from .schema import Bundle, Config, Key, Start, unique, validate_case

RULES = Config(id="rules", label="Rules only", model="rules")


class AutoApplyLab:
    def __init__(self, backend=None):
        self.reader = ResumeLab(backend).reader
        self.people = {}
        self.cases = {}
        self.keys = {}
        self.runs = {}
        self.tasks = set()
        self.signals = {}
        self.slots = asyncio.Semaphore(4)

    def add_tests(self, bundle):
        bundle = Bundle.model_validate(bundle)
        try:
            if (
                unique(bundle.applicants) & self.people.keys()
                or unique(bundle.applications) & self.cases.keys()
            ):
                raise ValueError("IDs already exist.")
            people = {**self.people, **{p.id: p for p in bundle.applicants}}
            if bundle.keys.keys() - {a.id for a in bundle.applications}:
                raise ValueError("Unknown key reference.")
            for app in bundle.applications:
                if app.applicantId not in people:
                    raise ValueError("Unknown applicant.")
                validate_case(app, people[app.applicantId], bundle.keys.get(app.id))
        except ValueError as exc:
            raise LabInputError(str(exc)) from exc
        self.people = people
        self.cases.update({a.id: a for a in bundle.applications})
        self.keys.update(bundle.keys)
        return [a.id for a in bundle.applications]

    def add_key(self, case, key, *, replace=False):
        key = TypeAdapter(Key).validate_python(key)
        if case not in self.cases:
            raise LabInputError("Unknown case.", 404)
        if case in self.keys and not replace:
            raise LabInputError("Key already exists.", 409)
        app = self.cases[case]
        try:
            validate_case(app, self.people[app.applicantId], key)
        except ValueError as exc:
            raise LabInputError(str(exc)) from exc
        self.keys[case] = key
        for run in self.runs.values():
            if run["caseId"] == case:
                run["rescored"] = True
                run["version"] += 1

    def delete_case(self, case):
        if case not in self.cases:
            raise LabInputError("Unknown application.", 404)
        if any(r["caseId"] == case for r in self.runs.values()):
            raise LabInputError("Delete the application's runs and batches first.", 409)
        app = self.cases.pop(case)
        self.keys.pop(case, None)
        if not any(a.applicantId == app.applicantId for a in self.cases.values()):
            self.people.pop(app.applicantId)

    def delete_batch(self, batch):
        ids = [
            id for id, run in self.runs.items() if run.get("from", {}).get("experimentId") == batch
        ]
        if not ids:
            raise LabInputError("Unknown batch.", 404)
        self._delete_runs(ids)

    def _delete_runs(self, ids):
        if any(
            col["status"] == "running" for id in ids for col in self.runs[id]["columns"].values()
        ):
            raise LabInputError("Wait for the run to finish or cancel it first.", 409)
        for id in ids:
            for cid in self.runs.pop(id)["columns"]:
                self.signals.pop((id, cid))

    def start(self, cases, configs=(), paused=False):
        spec = Start(cases=list(cases), configs=list(configs), paused=paused)
        cases = spec.cases
        try:
            ids = unique(spec.configs)
        except ValueError as exc:
            raise LabInputError(str(exc)) from exc
        if (
            len(spec.configs) == 1
            or "rules" in ids
            or any(c.model not in self.reader.endpoints for c in spec.configs)
        ):
            raise LabInputError("Use 2–4 configured models or an empty list for rules only.")
        if set(cases) - self.cases.keys() or len(set(cases)) != len(cases):
            raise LabInputError("Unknown or repeated application.")
        if len(self.runs) + len(cases) > 100:
            raise LabInputError("Remove earlier runs first.")
        try:
            self.gf = replay.connect(self.reader)
        except (RuntimeError, ImportError) as exc:
            raise LabInputError(str(exc), 503) from exc
        batch = uuid4().hex if len(cases) > 1 else None
        ids = []
        for case in cases:
            id = uuid4().hex
            ids.append(id)
            run = dict(
                version=0,
                id=id,
                caseId=case,
                createdAt=round(time() * 1000),
                name=self.cases[case].company,
                configs=[c.model_dump() for c in [RULES, *spec.configs]],
                columns={},
                paused=paused,
            )
            if batch:
                run["from"] = dict(experimentId=batch, name=f"{len(cases)} applications")
            self.runs[id] = run
            for c in [RULES, *spec.configs]:
                self._queue(run, c)
        return dict(ids=ids, batch=batch)

    def _queue(self, run, c):
        prior = run["columns"].get(c.id, {})
        previous = prior.get("result") if prior.get("status") == "done" else prior.get("previous")
        col = dict(
            status="running",
            elapsed=0,
            attempt=prior.get("attempt", 0) + 1,
            previous=previous,
            active=None,
            result=dict(configId=c.id, rows={}, order=[], totalMs=0, stopped=None),
        )
        run["columns"][c.id] = col
        run["version"] += 1
        stop = threading.Event()
        self.signals[run["id"], c.id] = stop
        task = asyncio.create_task(self._execute(run, c, col, stop))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    async def _execute(self, run, c, col, stop):
        loop = asyncio.get_running_loop()
        app = self.cases[run["caseId"]]
        person = self.people[app.applicantId]
        result = col["result"]

        def record(row):
            if stop.is_set():
                return
            id = row["rowId"]
            if id not in result["rows"]:
                result["order"].append(id)
            result["rows"][id] = row
            run["version"] += 1
            col["elapsed"] = result["totalMs"] = row.get("observedMs", row["endMs"])

        def publish(row):
            loop.call_soon_threadsafe(record, deepcopy(row))

        # Keep browser state across pauses, but only active workers hold a slot.
        acquired = None
        active_seconds = 0.0

        def release():
            nonlocal acquired, active_seconds
            if acquired is not None:
                active_seconds += monotonic() - acquired
                acquired = None
                self.slots.release()

        async def wait(id=None):
            nonlocal acquired
            while not stop.is_set():
                if run["paused"] and not run.get("step"):
                    release()
                    if col["active"] is not None:
                        col["active"] = None
                        run["version"] += 1
                    await asyncio.sleep(0.03)
                elif acquired is None:
                    await self.slots.acquire()
                    acquired = monotonic()
                else:
                    if id is not None:
                        run["step"] = False
                        col["active"] = id
                        run["version"] += 1
                    return
            raise InterruptedError()

        def bridge(coro):
            future = asyncio.run_coroutine_threadsafe(coro, loop)
            while not future.done():
                if stop.wait(0.02):
                    future.cancel()
                    raise InterruptedError()
            return future.result()

        def gate(id):
            bridge(wait(id))
            if stop.is_set():
                raise InterruptedError()

        def ask(task, data, options):
            if stop.is_set():
                raise InterruptedError()
            return bridge(provider.request(self.reader, c, person, task, data, options, stop))

        try:
            await wait()
            stopped, review = await asyncio.to_thread(
                replay.replay, self.gf, app, person, ask if c.id != "rules" else None, gate, publish
            )
            if stop.is_set():
                return
            result.update(stopped=stopped, review=review)
            calls = [r["call"] for r in result["rows"].values() if r["call"]]
            if review:
                calls.append(review["call"])
            if calls and all(x["error"] for x in calls):
                col.update(status="failed", error="No usable model replies")
            else:
                col.update(status="done", previous=None)
        except Exception as exc:
            if not stop.is_set():
                logging.error("Auto Apply replay failed (%s)", type(exc).__name__)
                col.update(status="failed", error=f"Replay failed ({type(exc).__name__})")
        finally:
            release()
            col["active"] = None
            col["elapsed"] = result["totalMs"] = max(
                result["totalMs"], round(active_seconds * 1000)
            )
            run["version"] += 1

    async def wait(self, id):
        """Wait for this run, without starting or retrying a call."""
        run = self.runs[id]
        while any(c["status"] == "running" for c in run["columns"].values()):
            await asyncio.sleep(0.05)
        return run

    def scores(self, id):
        from .scoring import scores

        if id not in self.runs:
            raise LabInputError("Unknown run.", 404)
        run = self.runs[id]
        return scores(run, self.keys.get(run["caseId"]))

    def control(self, id, action, column=None):
        run = self.runs.get(id)
        if not run or (column and column not in run["columns"]):
            raise LabInputError("Unknown run or column.", 404)
        run["version"] += 1
        if action in ("pause", "resume", "step"):
            run.update(paused=action != "resume", step=action == "step")
        elif action == "cancel":
            for cid, col in run["columns"].items():
                if (not column or column == cid) and col["status"] == "running":
                    self.signals[id, cid].set()
                    col.update(status="canceled", active=None)
        elif action == "retry" and column and run["columns"][column]["status"] != "running":
            run["step"] = False
            self._queue(run, Config(**next(c for c in run["configs"] if c["id"] == column)))
        elif action == "delete" and not run.get("from"):
            self._delete_runs([id])
        else:
            raise LabInputError("Unavailable operation.")

    async def close(self):
        for stop in self.signals.values():
            stop.set()
        await asyncio.gather(*self.tasks, return_exceptions=True)
