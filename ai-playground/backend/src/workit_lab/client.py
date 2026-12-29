"""Small synchronous client for a running local playground. No WorkIt imports."""

from pathlib import Path
from typing import Sequence

import httpx

from .cases import AnswerKey
from .config import RunConfig


class LabClient:
    """Use with a running server. No models are called unless explicitly selected."""

    def __init__(self, port: int = 7860, *, timeout: float = 180):
        self.url = f"http://127.0.0.1:{int(port)}/resume"
        self.timeout = timeout

    def _request(self, method, route="", **kwargs):
        response = httpx.request(
            method, self.url + route, timeout=self.timeout, trust_env=False, **kwargs
        )
        response.raise_for_status()
        return response.json() if response.content else None

    def catalog(self) -> dict:
        return self._request("GET")

    @staticmethod
    def _source(case, document):
        if bool(case) == (document is not None):
            raise ValueError("Supply exactly one of case or document.")
        if document is None:
            return {"case": case}, {}
        path = Path(document)
        return {}, {"document": (path.name, path.read_bytes())}

    def preview(self, *, case: str | None = None, document: str | Path | None = None) -> dict:
        data, files = self._source(case, document)
        return self._request("POST", "/preview", data=data, files=files)

    def prompt(
        self,
        *,
        case: str | None = None,
        document: str | Path | None = None,
        config: RunConfig | dict | None = None,
    ) -> dict:
        data, files = self._source(case, document)
        data["config"] = RunConfig.parse(config).model_dump_json()
        return self._request("POST", "/prompt", data=data, files=files)

    def clear_cache(self):
        self._request("DELETE", "/cache")

    def compare(
        self,
        *,
        case: str | None = None,
        document: str | Path | None = None,
        models: Sequence[str] = (),
        config: RunConfig | dict | None = None,
    ) -> dict:
        data, files = self._source(case, document)
        if isinstance(models, str):
            raise ValueError("Pass a sequence of model IDs.")
        data["config"] = RunConfig.parse(config).model_dump_json()
        return self._request("POST", "/compare", data={**data, "models": list(models)}, files=files)

    def add_test(
        self,
        *,
        answer_key: dict | AnswerKey | str | Path,
        case: str | None = None,
        document: str | Path | None = None,
    ) -> str:
        data, files = self._source(case, document)
        key = AnswerKey.from_input(answer_key)
        contents = key.model_dump_json(exclude_none=True, exclude_unset=True).encode()
        files["answer_key"] = ("answer.json", contents, "application/json")
        return self._request("POST", "/tests", data=data, files=files)["id"]

    def delete_test(self, case: str) -> None:
        self._request("DELETE", f"/tests/{case}")

    def start_evaluation(
        self, *, cases: Sequence[str], models: Sequence[str], config: RunConfig | dict | None = None
    ) -> dict:
        data = {
            "cases": list(cases),
            "models": list(models),
            "config": RunConfig.parse(config).model_dump(),
        }
        return self._request("POST", "/evaluations", json=data)

    def evaluations(self) -> list[dict]:
        return self._request("GET", "/evaluations")

    def evaluation(self, id: str) -> dict:
        return self._request("GET", f"/evaluations/{id}")

    def evaluation_case(self, id: str, case: str) -> dict:
        return self._request("GET", f"/evaluations/{id}/cases/{case}")

    def cancel_evaluation(self, id: str) -> dict:
        return self._request("POST", f"/evaluations/{id}/cancel")

    def retry_evaluation(self, id: str) -> dict:
        return self._request("POST", f"/evaluations/{id}/retry")

    def delete_evaluation(self, id: str):
        self._request("DELETE", f"/evaluations/{id}")
