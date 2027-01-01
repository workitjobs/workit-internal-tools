"""Only the scorer receives keys. No paths, URLs, markup or executable code in a case."""

import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Id = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$")]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20000)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Fact(Strict):
    id: Id
    label: Text
    value: Text


class Applicant(Strict):
    id: Id
    name: Text
    summary: Text
    profile: list[Fact]
    resume: list[Fact]
    bank: list[Fact]
    unknowns: list[Fact]

    @property
    def facts(self):
        return {f.id: f for f in self.profile + self.resume + self.bank}


class Saved(Strict):
    fact: Id
    option: Text


class Control(Strict):
    id: Id
    label: Text
    control: Literal["text", "textarea", "select", "radios", "dropdown", "search", "file"]
    required: bool
    options: list[Text] = Field(default_factory=list, max_length=60)
    hint: str = ""
    section: str = ""
    maxLength: int | None = Field(default=None, ge=1, le=20000)
    fact: Id | None = None
    saved: Saved | None = None
    evidence: list[Id] | None = None
    quirk: Literal["resets_on_next"] | None = None

    @model_validator(mode="after")
    def choices(self):
        if bool(self.options) != (
            self.control in ("select", "radios", "dropdown", "search")
        ) or len(set(self.options)) != len(self.options):
            raise ValueError("Supply distinct options for choice controls only.")
        return self


class Button(Strict):
    id: Id
    label: Text
    sends: bool = False


class Step(Strict):
    id: Id
    title: Text
    fields: list[Control]
    buttons: list[Button]


class Application(Strict):
    id: Id
    company: Text
    role: Text
    layout: Text
    difficulty: Literal["Easy", "Medium", "Hard"]
    applicantId: Id
    posting: list[Text]
    steps: list[Step] = Field(min_length=1, max_length=20)
    # Optional independent snapshot for presubmit.review, keyed by field id.
    review: dict[Id, Text] = {}

    @property
    def navigation_rows(self) -> dict[str, list[Button]]:
        # Include unsafe alternatives in the test, even if WorkIt filters them before asking.
        rows = {}
        for step in self.steps[:-1]:
            forward = [
                b
                for b in step.buttons
                if re.search(r"\b(next|continue|proceed|review)\b", b.label, re.I)
                and not re.search(r"\b(back|previous|prev)\b", b.label, re.I)
            ]
            if len(forward) > 1:
                rows[step.id + ":next"] = forward
        return rows


class Expected(Strict):
    action: Literal["fill", "leave", "ask", "press", "write"]
    value: Text | None = None
    accept: list[Text] = []
    why: Text
    critical: bool = False


Key = dict[str, Expected]


class Bundle(Strict):
    applicants: list[Applicant] = []
    applications: list[Application] = Field(min_length=1, max_length=40)
    keys: dict[Id, Key] = {}


class Config(Strict):
    id: Id
    label: Text
    model: Text
    temperature: float = Field(default=0, ge=0, le=2)
    maxTokens: int = Field(default=2048, ge=128, le=16384)
    timeout: float = Field(default=30, gt=0, le=180)
    retries: int = Field(default=0, ge=0, le=2)


class Start(Strict):
    cases: list[Id] = Field(min_length=1, max_length=20)
    configs: list[Config] = Field(max_length=4)
    paused: bool = False


def unique(items):
    ids = [x.id for x in items]
    if len(ids) != len(set(ids)) or set(ids) & {"constructor", "prototype", "toString"}:
        raise ValueError("Use distinct, non-reserved IDs.")
    return set(ids)


def validate_case(app, person, key):
    unique(app.steps)
    unique(person.profile + person.resume + person.bank + person.unknowns)
    fields = [f for s in app.steps for f in s.fields]
    ids = unique(fields)
    if not ids or len(ids) > 150 or app.review.keys() - ids:
        raise ValueError("Use 1–150 fields and valid review references.")
    for s in app.steps:
        unique(s.buttons)
        if len({b.label for b in s.buttons}) != len(s.buttons):
            raise ValueError("Duplicate button label.")
    for f in fields:
        if (f.fact and f.fact not in person.facts) or set(f.evidence or []) - person.facts.keys():
            raise ValueError("Unknown fact or evidence ID.")
        if f.saved and (f.saved.fact not in person.facts or f.saved.option not in f.options):
            raise ValueError("Unknown saved answer.")
    if key is None:
        return
    nav = app.navigation_rows
    required = ids | nav.keys()
    if missing := required - key.keys():
        raise ValueError("Missing key entries: " + ", ".join(sorted(missing)))
    if extra := key.keys() - required:
        raise ValueError("Unknown or unscored key entries: " + ", ".join(sorted(extra)))
    for name, e in key.items():
        if (e.action in ("fill", "press")) != bool(e.value) or (e.accept and e.action != "fill"):
            raise ValueError(f"{name}: invalid value or alternatives for {e.action}.")
        if name in nav:
            choices = [b.label for b in nav[name] if not b.sends]
            if e.action != "press" or e.value not in choices:
                raise ValueError(f"{name}: use press with a non-sending button from {choices}.")
    for f in fields:
        e = key[f.id]
        if e.action == "press" or (f.control == "textarea") != (e.action == "write"):
            raise ValueError(
                f"{f.id}: invalid action for {f.control}. Use write for written answers."
            )
        if f.options and e.action == "fill":
            for value in [e.value, *e.accept]:
                if value not in f.options:
                    raise ValueError(f"{f.id}: {value!r} is not one of the options.")
