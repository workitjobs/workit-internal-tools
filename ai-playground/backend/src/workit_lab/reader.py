"""Only this adapter imports the developer's WorkIt checkout."""

import inspect
import json
import os
import sys
import unicodedata
from pathlib import Path
from time import perf_counter

from .cases import Document, LabInputError, TestCase
from .config import RunConfig, checkout, estimated_cost, price_table
from .model import MemoryModel, Prompt, ReplyCache
from .trace import pipeline, stage


def load(backend: Path):
    backend = backend.resolve()
    script = backend / "app/scripts/reading_score.py"
    if not script.is_file():
        raise RuntimeError("Set --backend to the WorkIt backend directory.")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(backend))
    from app.config import Settings
    from app.scripts import reading_score as reader
    from workit_scout.llm import ScoutUnavailable

    if Path(reader.__file__).resolve() != script:
        raise RuntimeError("A different WorkIt checkout was imported.")
    inspect.signature(reader.read_three).bind(None, None, None, links=())
    inspect.signature(reader.score).bind(None, [], [])
    inspect.signature(reader.bank_import.read_resume).bind(None, None, None, links=())
    inspect.signature(reader.bank_import.read_with_model).bind(None, None, identity=None)
    inspect.signature(reader.LLM.complete_json).bind(
        None,
        None,
        None,
        identity=None,
        temperature=None,
        max_tokens=None,
        wait=None,
        answered=None,
        feature="parsing",
    )
    inspect.signature(reader.pair).bind([], [])
    raw_prices = os.environ.get(
        "MODEL_PRICES", reader.dotenv_values(reader.ENV_FILE).get("MODEL_PRICES")
    )
    prices = Settings.model_construct(model_prices=raw_prices or "").prices
    return ResumeReader(reader, ScoutUnavailable, prices, checkout(backend))


class ResumeReader:
    def __init__(self, reader, unavailable, prices, git):
        self.unavailable = unavailable
        self.prices = price_table(prices)
        self.git = git
        self.cache = ReplyCache()
        self.reader = reader
        self.cases = {p.stem: p for p in sorted(reader.DEFAULT_SET.glob("*.json"))}
        settings = reader.ScoutSettings(_env_file=reader.ENV_FILE)
        self.endpoints = {f"scout-{i}": endpoint for i, endpoint in enumerate(settings.chain(), 1)}
        for name in reader.PRESETS:
            try:
                chain = reader.chain_of(name, settings)
            except SystemExit:  # WorkIt's CLI exits for a missing provider key.
                continue
            if len(chain) == 1:
                self.endpoints[name] = chain[0]

    def catalog(self):
        data = {
            "git": self.git,
            "defaults": {
                "temperature": self.reader.bank_import.READING_TEMPERATURE,
                "timeout": self.reader.bank_import.MODEL_TRY_SECONDS,
                "overall_timeout": self.reader.bank_import.MODEL_WAIT_SECONDS,
            },
            "cases": list(self.cases),
            "models": [
                {"id": name, "model": endpoint.model, "configured": True}
                for name, endpoint in self.endpoints.items()
                if name.startswith("scout-")
            ]
            + [
                {"id": name, "model": preset[0][1], "configured": name in self.endpoints}
                for name, preset in self.reader.PRESETS.items()
            ],
        }

        for model in data["models"]:
            model["price"] = self.prices.get(model["model"])
        return data

    def case(self, case: str) -> TestCase:
        key = self.cases[case]
        answer = json.loads(key.read_text(encoding="utf-8"))
        path = (key.parent / answer["file"]).resolve()
        if path.parent != key.parent.resolve() or not path.is_file():
            raise LabInputError("Missing resume file for this case.", 404)
        return TestCase(Document(path.name, path.read_bytes()), answer)

    def expected(self, answer):
        # Matching the scoring catalog here keeps aliases and unscored skills out
        # of the browser's list of misses. Never include the masking identity.
        skills = dict.fromkeys(self.reader.skill_catalog.canonical(x) for x in answer.get("skills", []))
        return {"entries": answer["entries"], "skills": [name for name in skills if name]}

    async def upload(self, data, suffix):
        extracted = await self.reader.extract(data, suffix)
        return extracted.text, extracted.links

    def identity(self, answer):
        person = (answer or {}).get("person", {})
        return self.reader.Identity(
            person.get("name"), person.get("email"), person.get("phone"), person.get("links", ())
        )

    async def prompt(self, text, answer, config: RunConfig):
        # Follow read_resume's input path without calling a provider or the upload routes.
        bank = self.reader.bank_import
        sent = bank._from_first_heading(unicodedata.normalize("NFKC", bank.fix_symbols(text)))
        prompt = await bank.read_with_model(sent, Prompt(config), identity=self.identity(answer))
        prompt["overall_timeout"] = bank.MODEL_WAIT_SECONDS + bank.extra_seconds(sent)
        return prompt

    def section_scores(self, answer, entries):
        # Match once across the whole document. Independent pairing per section would
        # incorrectly penalize or reward a role filed under the wrong heading.
        r = self.reader
        pairs = r.pair(answer["entries"], entries)
        by_section = {}
        for i, key in enumerate(answer["entries"]):
            match = [entries[pairs[i]]] if i in pairs else []
            score = r.score({"entries": [key]}, match, [])
            totals = by_section.setdefault(key["section"], [0, 0])
            totals[0] += score.right
            totals[1] += score.total
        return by_section

    def result(self, entries, skills, answer):
        r = self.reader
        score = r._plain(r.score(answer, entries, skills)) if answer else None
        result = {"entries": entries, "skills": skills, "score": score}
        if answer:
            result["canonical_skills"] = [r.skill_catalog.canonical(x) or x for x in skills]
        return result

    async def compare(self, text, links, answer, models, *, config, extract, sections=False):
        r = self.reader
        if not models:
            start = perf_counter()
            rules = await r.bank_import.read_resume(text, links=links)
            read = perf_counter()
            parser = self.result(rules.entries, [s for s, _ in rules.skills], answer)
            trace = [
                extract,
                stage(
                    "parser", "Rule-based parser", read - start, output=f"{len(rules.entries)} entries"
                ),
                stage(
                    "score",
                    "Score reading",
                    perf_counter() - read if answer else 0,
                    "ok" if answer else "skipped",
                    note="Answer key" if answer else "No answer key",
                ),
            ]
            return {"parser": parser, "runs": [], "trace": trace, "git": self.git}

        runs = []
        for name in models:
            endpoint = self.endpoints[name]
            chain = [endpoint]
            if config.fallback_model and config.fallback_model != name:
                chain.append(self.endpoints[config.fallback_model])
            client = r.MeteredLLM(chain)
            model = MemoryModel(client, config, self.cache, name, self.unavailable)
            try:
                started = perf_counter()
                reading = await r.read_three(text, model, self.identity(answer), links=links)
                finished = perf_counter()
            finally:
                # WorkIt creates an AsyncOpenAI client per endpoint. Close these explicitly in a long-lived API.
                for _, connection in client._endpoints:
                    await connection.close()
            if not reading.ai_failed:
                model.remember()
            measuring = perf_counter()
            views = {k: self.result(reading.entries[k], reading.skills[k], answer) for k in r.READERS}
            attempts = [
                {
                    k: v
                    for k, v in call.items()
                    if k in ("model", "seconds", "input_tokens", "output_tokens", "error")
                }
                for call in reading.meter
            ]
            run = {
                "preset": name,
                "model": endpoint.model,
                "answered_by": model.answered_by,
                "fallback": reading.ai_failed,
                "reason": reading.reason,
                "ai": views["AI"] if model.last is not None else None,
                "combined": views["combined"],
                "reply": model.last,
                "seconds": reading.seconds,
                "attempts": attempts,
                "cached": model.cached,
                "prompt": model.prompt,
                "cost_usd": 0 if model.cached else estimated_cost(attempts, self.prices),
            }
            if sections and answer:
                run["by_section"] = self.section_scores(
                    answer, [] if reading.ai_failed else reading.entries["AI"]
                )
            run["trace"] = pipeline(
                extract,
                started,
                model,
                reading,
                finished,
                attempts,
                perf_counter() - measuring if answer else 0,
                bool(answer),
            )
            runs.append(run)
        return {"parser": views["rule-based"], "runs": runs, "git": self.git}
