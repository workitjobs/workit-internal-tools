"""Run controls shared by the package, local API and dataset jobs."""

import math
import subprocess
from pathlib import Path
from typing import Literal

from pydantic import Field, ValidationError, field_validator

from .cases import LabInputError, StrictModel


class RunConfig(StrictModel):
    """None inherits WorkIt's values, including its adaptive wait for long resumes."""

    temperature: float | None = Field(None, ge=0, le=2)
    max_tokens: int | None = Field(None, ge=1, le=65536)
    timeout: float | None = Field(None, ge=1, le=30)
    retries: int = Field(0, ge=0, le=2)
    fallback_model: str | None = Field(None, min_length=1, max_length=128)
    cache: Literal["fresh", "cached"] = "fresh"
    system_prompt: str | None = Field(None, min_length=1, max_length=32768)

    @field_validator("system_prompt")
    @classmethod
    def nonblank(cls, text):
        if text is not None and not text.strip():
            raise ValueError("Enter a prompt or reset it to null.")
        return text

    @classmethod
    def parse(cls, value):
        if value is None:
            return cls()
        try:
            if isinstance(value, str):
                return cls.model_validate_json(value)
            return cls.model_validate(value)
        except ValidationError as exc:
            issue = exc.errors(include_input=False, include_url=False)[0]
            field = ".".join(map(str, issue["loc"])) or "JSON"
            raise LabInputError(f"Invalid config at {field}: {issue['msg']}") from None


def checkout(backend: Path) -> dict | None:
    """Report the checkout at import time. Avoid index writes from git status."""
    try:
        result = subprocess.run(
            [
                "git",
                "--no-optional-locks",
                "-C",
                str(backend),
                "status",
                "--branch",
                "--porcelain=v2",
                "--untracked-files=normal",
            ],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=3,
            check=True,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    lines = result.stdout.splitlines()
    values = dict(row[2:].split(" ", 1) for row in lines if row.startswith("# branch."))
    oid = values.get("branch.oid", "")
    if not oid or oid == "(initial)":
        return None
    return {
        "branch": values.get("branch.head", "(detached)"),
        "commit": oid[:9],
        "dirty": any(not row.startswith("# ") for row in lines),
    }


def price_table(prices):
    return {
        model: {"input": a, "output": b}
        for model, (a, b) in prices.items()
        if all(math.isfinite(x) and x >= 0 for x in (a, b))
    }


def estimated_cost(attempts, prices):
    """Use the answering endpoints' token counts. Never treat unknown rates as zero."""
    usage = [a for a in attempts if "input_tokens" in a and "output_tokens" in a]
    if not usage or any(a.get("model") not in prices for a in usage):
        return None
    return (
        sum(
            a["input_tokens"] * prices[a["model"]]["input"]
            + a["output_tokens"] * prices[a["model"]]["output"]
            for a in usage
        )
        / 1_000_000
    )
