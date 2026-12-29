"""Only this adapter imports the developer's WorkIt checkout."""

import inspect
import json
import sys
from pathlib import Path


def load(backend: Path):
    backend = backend.resolve()
    script = backend / "app/scripts/reading_score.py"
    if not script.is_file():
        raise RuntimeError("Set --backend to the WorkIt backend directory.")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(backend))
    from app.scripts import reading_score as reader

    if Path(reader.__file__).resolve() != script:
        raise RuntimeError("A different WorkIt checkout was imported.")
    inspect.signature(reader.read_three).bind(None, None, None, links=())
    inspect.signature(reader.score).bind(None, [], [])
    inspect.signature(reader.bank_import.read_resume).bind(None, None, None, links=())
    return ResumeReader(reader)


class MemoryModel:
    """Expose read_three's meter and last reply without writing .reading_cache."""

    def __init__(self, client):
        self.client = client
        self.last = None
        self.meter = []
        self.missed = False

    async def complete_json(self, *args, **kwargs):
        try:
            self.last = await self.client.complete_json(*args, **kwargs)
            return self.last
        finally:
            self.meter = self.client.meter
            # Cancellation can interrupt MeteredLLM before it records timing.
            for attempt in self.meter:
                if "seconds" not in attempt:
                    attempt.setdefault("error", "interrupted")


class ResumeReader:
    def __init__(self, reader):
        self.reader = reader
        self.cases = {p.stem: p for p in sorted(reader.DEFAULT_SET.glob("*.json"))}
        settings = reader.ScoutSettings(_env_file=reader.ENV_FILE)
        self.endpoints = {
            f"scout-{i}": endpoint for i, endpoint in enumerate(settings.chain(), 1)
        }
        for name in reader.PRESETS:
            try:
                chain = reader.chain_of(name, settings)
            except SystemExit:  # WorkIt's CLI exits for a missing provider key.
                continue
            if len(chain) == 1:
                self.endpoints[name] = chain[0]

    def catalog(self):
        return {
            "cases": list(self.cases),
            "models": [
                {"id": name, "model": endpoint.model, "configured": True}
                for name, endpoint in self.endpoints.items()
                if name.startswith("scout-")
            ] + [
                {"id": name, "model": preset[0][1], "configured": name in self.endpoints}
                for name, preset in self.reader.PRESETS.items()
            ],
        }

    async def example(self, case):
        key = self.cases[case]
        answer = json.loads(key.read_text(encoding="utf-8"))
        text, links = await self.reader.read_file(key.parent / answer["file"])
        return text, links, answer

    async def upload(self, data, suffix):
        extracted = await self.reader.extract(data, suffix)
        return extracted.text, extracted.links, None

    async def compare(self, text, links, answer, models):
        r = self.reader
        person = (answer or {}).get("person", {})
        identity = r.Identity(person.get("name"), person.get("email"),
                              person.get("phone"), person.get("links", ()))

        def result(entries, skills):
            score = r._plain(r.score(answer, entries, skills)) if answer else None
            return {"entries": entries, "skills": skills, "score": score}

        if not models:
            rules = await r.bank_import.read_resume(text, links=links)
            return {"parser": result(rules.entries, [s for s, _ in rules.skills]), "runs": []}

        runs = []
        for name in models:
            endpoint = self.endpoints[name]
            model = MemoryModel(r.MeteredLLM([endpoint]))
            reading = await r.read_three(text, model, identity, links=links)
            views = {k: result(reading.entries[k], reading.skills[k]) for k in r.READERS}
            runs.append({
                "preset": name, "model": endpoint.model,
                "fallback": reading.ai_failed, "reason": reading.reason,
                "ai": views["AI"] if model.last is not None else None,
                "combined": views["combined"], "reply": model.last,
                "seconds": reading.seconds,
                "attempts": [{k: v for k, v in call.items() if k != "sent"}
                             for call in reading.meter],
            })
        return {"parser": views["rule-based"], "runs": runs}
