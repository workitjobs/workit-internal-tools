"""Shared Python and HTTP entry points around the local WorkIt adapter."""

import os
from pathlib import Path
from time import perf_counter
from typing import Sequence

from fastapi.encoders import jsonable_encoder

from .cases import AnswerKey, Document, LabInputError, SessionTests
from .config import RunConfig
from .evaluations import Evaluations
from .reader import ResumeReader, load
from .trace import extraction


class ResumeLab:
    """In-process runner. Use one WorkIt checkout per interpreter."""

    def __init__(self, backend: str | Path | ResumeReader | None = None):
        if backend is None:
            backend = os.environ.get("WORKIT_BACKEND", Path.cwd())
        self.reader = backend if isinstance(backend, ResumeReader) else load(Path(backend))
        self.tests = SessionTests()
        self.evaluations = Evaluations(self)

    def catalog(self):
        catalog = self.reader.catalog()
        catalog["cases"].extend(self.tests.items)
        catalog["tests"] = {k: v.document.name for k, v in self.tests.items.items()}
        catalog["documents"] = {}
        for case in catalog["cases"]:
            try:
                doc, key = self._source(case, None)
            except LabInputError:
                continue
            catalog["documents"][case] = {
                "file": doc.name,
                "size": len(doc.data),
                "layout": key.get("layout"),
                "entries": len(key["entries"]),
            }
        return catalog

    def _source(self, case: str | None, document: Document | str | Path | None):
        if bool(case) == (document is not None):
            raise LabInputError("Choose one example or one document.")
        if case:
            item = self.tests.items.get(case)
            if not item:
                if case not in self.reader.cases:
                    raise LabInputError("Unknown resume example.", 404)
                item = self.reader.case(case)
            return item.document, item.answer
        if isinstance(document, Document):
            return document, None
        path = Path(document)
        return Document(path.name, path.read_bytes()), None

    def case_document(self, case: str) -> Document:
        return self._source(case, None)[0]

    async def preview(self, *, case: str | None = None, document: Document | str | Path | None = None):
        doc, answer = self._source(case, document)
        text, _ = await self._extract(doc)
        return {
            "file": doc.name,
            "size": len(doc.data),
            "kind": doc.suffix[1:],
            "text": text,
            "answer": self.reader.expected(answer) if answer else None,
        }

    async def _extract(self, document: Document):
        try:
            text, links = await self.reader.upload(document.data, document.suffix)
        except Exception:
            raise LabInputError("Could not extract the document.") from None
        if not text or not text.strip():
            raise LabInputError("No readable text.")
        return text, links

    async def add_test(
        self,
        *,
        answer_key: AnswerKey | dict | str | Path,
        case: str | None = None,
        document: Document | str | Path | None = None,
    ) -> str:
        doc, _ = self._source(case, document)
        key = AnswerKey.from_input(answer_key)
        await self._extract(doc)
        return self.tests.add(doc, key)

    def delete_test(self, case: str):
        if case in self.tests.items:
            self.evaluations.forget_case(case)
        self.tests.delete(case)
        self.reader.cache.clear()

    def options(self, models, config):
        options = RunConfig.parse(config)
        if (
            isinstance(models, str)
            or len(set(models)) != len(models)
            or any(m not in self.reader.endpoints for m in models)
        ):
            raise LabInputError("Choose distinct configured models from GET /resume.")
        if options.fallback_model and options.fallback_model not in self.reader.endpoints:
            raise LabInputError("Choose a configured fallback model.")
        return options

    async def prompt(
        self,
        *,
        case: str | None = None,
        document: Document | str | Path | None = None,
        config: RunConfig | dict | None = None,
    ) -> dict:
        options = self.options((), config)
        doc, answer = self._source(case, document)
        text, _ = await self._extract(doc)
        return await self.reader.prompt(text, answer, options)

    async def compare(
        self,
        *,
        case: str | None = None,
        document: Document | str | Path | None = None,
        models: Sequence[str] = (),
        config: RunConfig | dict | None = None,
        sections: bool = False,
    ) -> dict:
        options = self.options(models, config)
        doc, answer = self._source(case, document)
        started = perf_counter()
        text, links = await self._extract(doc)
        extract = extraction(perf_counter() - started, doc, text)
        return jsonable_encoder(
            await self.reader.compare(
                text, links, answer, models, config=options, extract=extract, sections=sections
            )
        )

    async def evaluate(
        self, *, cases: Sequence[str], models: Sequence[str], config: RunConfig | dict | None = None
    ) -> dict:
        """Run a dataset in-process and return its summary when complete."""
        started = self.evaluations.start(cases=list(cases), models=list(models), config=config)
        job = self.evaluations.get(started["id"])
        await job.task
        return job.snapshot()
