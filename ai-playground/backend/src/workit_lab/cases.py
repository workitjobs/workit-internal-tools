"""In-memory, developer-supplied test cases. Never resolve a submitted filename."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Literal, Self
from uuid import uuid4

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
    model_validator,
)

DOCUMENT_LIMIT = 5 * 1024 * 1024
KEY_LIMIT = 512 * 1024
MAX_TESTS = 20
MAGIC = {".pdf": b"%PDF", ".docx": b"PK\x03\x04"}

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=8192)]
Month = Annotated[str, Field(pattern=r"^\d{4}(-(0[1-9]|1[0-2]))?$")]


class LabInputError(ValueError):
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Person(StrictModel):
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    links: list[Text] = Field(default_factory=list)


class AnswerEntry(StrictModel):
    section: Literal[
        "education", "experience", "leadership", "projects", "awards", "certifications", "custom"
    ]
    title: Text
    organization: Text | None = None
    issuer: Text | None = None
    location: Text | None = None
    degree: Text | None = None
    field_of_study: Text | None = None
    gpa: float | None = Field(None, ge=0, le=100)
    start: Month | None = None
    end: Month | Literal["present"] | None = None
    date: Month | None = None
    expected: bool = False
    link: Text | None = None
    bullets: list[Text] = Field(default_factory=list)
    coursework: list[Text] = Field(default_factory=list)
    tools: list[Text] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_expected(self):
        if self.expected and self.end in (None, "present"):
            raise ValueError("An expected end needs a date.")
        return self


class AnswerKey(StrictModel):
    """WorkIt's reading_set JSON. File and layout are descriptive only."""

    file: str | None = None
    layout: str | None = None
    person: Person = Field(default_factory=Person)
    entries: list[AnswerEntry] = Field(min_length=1, max_length=300)
    skills: list[Text] = Field(default_factory=list)

    @classmethod
    def from_input(cls, value: dict | Self | str | Path) -> Self:
        """The Python entry points accept local paths, while the HTTP boundary accepts only bytes."""
        if isinstance(value, cls):
            data = value.model_dump_json(exclude_none=True, exclude_unset=True).encode()
        elif isinstance(value, dict):
            data = json.dumps(value, ensure_ascii=False).encode()
        else:
            with Path(value).open("rb") as file:
                data = file.read(KEY_LIMIT + 1)
        return cls.parse(data)

    @classmethod
    def parse(cls, data: bytes) -> Self:
        if len(data) > KEY_LIMIT:
            raise LabInputError("Answer key exceeds 512 KiB.", 413)
        try:
            return cls.model_validate_json(data)
        except ValidationError as exc:
            issue = exc.errors(include_input=False, include_url=False)[0]
            field = ".".join(map(str, issue["loc"])) or "JSON"
            raise LabInputError(f"Invalid answer key at {field}: {issue['msg']}") from None


@dataclass(frozen=True)
class Document:
    name: str
    data: bytes

    @property
    def suffix(self):
        return Path(self.name).suffix.lower()

    def __post_init__(self):
        if len(self.data) > DOCUMENT_LIMIT:
            raise LabInputError("Document exceeds 5 MiB.", 413)
        if self.suffix not in MAGIC or not self.data.startswith(MAGIC[self.suffix]):
            raise LabInputError("Expected a PDF or DOCX.")


@dataclass(frozen=True)
class TestCase:
    document: Document
    answer: dict


class SessionTests:
    def __init__(self):
        self.items: dict[str, TestCase] = {}

    def add(self, document: Document, answer: AnswerKey) -> str:
        if len(self.items) >= MAX_TESTS:
            raise LabInputError("Delete a session test before adding another.", 409)
        # WorkIt's scorer distinguishes absent optional fields from explicit values.
        key = answer.model_dump(exclude_none=True, exclude_unset=True)
        key["file"] = document.name
        case_id = "session-" + uuid4().hex
        self.items[case_id] = TestCase(document, key)
        return case_id

    def delete(self, case_id: str):
        if self.items.pop(case_id, None) is None:
            raise LabInputError("Unknown session test.", 404)
