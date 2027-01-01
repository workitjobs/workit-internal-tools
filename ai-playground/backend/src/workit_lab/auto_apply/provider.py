"""WorkIt's versioned prompts and Scout schema validation. No access to scoring data."""

import asyncio
import re
from html import escape
from time import monotonic


def evidence(person, app, field=None):
    ids = field.evidence if field else None
    facts = [f for f in person.facts.values() if ids is None or f.id in ids]

    def block(name, group):
        body = "\n".join(f"{escape(f.label)}: {escape(f.value)}" for f in group if f in facts)
        return f"<{name}>{body}</{name}>"

    return {
        "sources": "\n".join(
            [
                block("profile", person.profile),
                block("story_bank", person.resume),
                block("stock_answers", person.bank),
            ]
        ),
        "posting": "<posting>"
        + escape("\n".join([app.company, app.role, *app.posting]))
        + "</posting>",
    }


_CLAUSE_START = re.compile(r"(?:^|[.!?,;:\n])\s*(?P<word>[A-Z][a-z]+)\b")
_OPENERS = {
    "After",
    "An",
    "As",
    "At",
    "Before",
    "Built",
    "By",
    "During",
    "For",
    "From",
    "However",
    "In",
    "It",
    "My",
    "On",
    "Our",
    "Since",
    "That",
    "The",
    "Then",
    "These",
    "They",
    "This",
    "To",
    "We",
    "When",
    "While",
    "With",
}


def checks(text, facts, posting=()):
    # A literal reference is a review aid, not a judgment about the claim.
    # Strip only known openers. A new sentence can start with a name.
    openers = {m.start("word") for m in _CLAUSE_START.finditer(text) if m["word"] in _OPENERS}
    claims = []
    for match in re.finditer(
        r"\b(?:\d+(?:[.,]\d+)*(?:st|nd|rd|th)?%?|[A-Z][\w-]+(?: [A-Z][\w-]+)*|first place)\b", text
    ):
        token = match.group()
        if match.start() in openers:
            token = token.partition(" ")[2]
            if not token:
                continue
        literal = re.compile(r"(?<!\w)" + re.escape(token) + r"(?!\w)", re.IGNORECASE)
        source = next(
            (f.id for f in facts if literal.search(f.value) or literal.search(f.label)), None
        )
        if source:
            claims.append({"quote": token, "source": source})
        elif not token[0].isdigit() and any(literal.search(line) for line in posting):
            claims.append({"quote": token, "posting": True})
        else:
            claims.append({"quote": token, "problem": "No literal match. Check the evidence."})
    return claims


async def request(reader, config, person, task, data, options, canceled):
    from app.apply_prompts import KINDS, said
    from workit_scout.llm import LLM, InvalidReply, ReplyCutOff, ScoutUnavailable

    kind = KINDS[task, 2 if task in ("essays.write", "presubmit.review") else 1]
    args = kind.data.model_validate(data)
    built = kind.build(args)
    if kind.applicant:
        built = said(built, args)
    messages = [
        {"role": "system", "content": built.system},
        {"role": "user", "content": built.prompt},
    ]
    contact = {f.id.split(".")[-1]: f.value for f in person.profile}
    identity = reader.identity(
        {
            "person": {
                "name": person.name,
                "email": contact.get("email"),
                "phone": contact.get("phone"),
            }
        }
    )
    log = {
        "task": task,
        "system": "",
        "user": "",
        "options": options,
        "attempts": [],
        "raw": None,
        "error": None,
        "answer": None,
        "cites": [],
        "claims": [],
        "inputTokens": 0,
        "outputTokens": 0,
        "ms": 0,
    }

    class Instrumented(LLM):
        async def _again(self, endpoint, ask, *args):
            return await ask(*args)  # only the explicit retry budget

        async def _complete_schema(self, client, endpoint, sent, name, schema):
            log["system"], log["user"] = [m["content"] for m in sent]
            try:
                text, spent = await super()._complete_schema(
                    client, endpoint, sent, name, schema, config.maxTokens, config.temperature
                )
            except ReplyCutOff:
                log["error"] = "cut_off"
                raise
            log["raw"] = text
            return text, spent

    llm = Instrumented([reader.endpoints[config.model]])
    reply = None
    try:
        for _ in range(config.retries + 1):
            if canceled.is_set():
                raise asyncio.CancelledError()
            start = monotonic()
            log.update(error=None, raw=None)
            spent = None
            try:
                async with asyncio.timeout(config.timeout):
                    reply, spent = await llm.complete_schema(
                        messages, built.schema, identity=identity, feature="mac"
                    )
            except TimeoutError:
                log["error"] = "timeout"
            except ScoutUnavailable as exc:
                spent = exc.spent
                log["error"] = log["error"] or (
                    "invalid" if isinstance(exc, InvalidReply) else "unavailable"
                )
            ms = round((monotonic() - start) * 1000)
            log["ms"] += ms
            log["attempts"].append({"ms": ms, "error": log["error"], "raw": log["raw"]})
            if spent:
                log["inputTokens"] += spent.input_tokens
                log["outputTokens"] += spent.output_tokens
            if reply is not None:
                break
    finally:
        for _, client in llm._endpoints:
            await client.close()
    return log, reply


def draft(ask, person, app, field):
    data = evidence(person, app, field)
    prose = field.control == "textarea"
    q = {
        "label": field.label,
        "kind": "textarea" if prose else "select" if field.options else "text",
        "options": field.options,
        "required": field.required,
        "max_length": field.maxLength,
        "description": field.hint,
        "section": field.section,
    }
    plan = None
    if prose:
        q["type"] = "general"
        data["questions"] = {"q1": q}
        plan, reply = ask("essays.plan", data, [])
        if not reply:
            return plan
        item = reply["plan"]["q1"]
        if any(slot["ask"] for slot in item["slots"]):
            return plan
        data["plans"] = {
            "q1": {
                **{
                    k: item[k]
                    for k in ("type", "story", "company_fact", "angle", "parts")
                    if k in item
                },
                "slots": {s["slot"]: s["quotes"] for s in item["slots"]},
            }
        }
    else:
        data["short_questions"] = {"q1": q}
    log, reply = ask("essays.write", data, field.options)
    if plan:
        log["planning"] = plan
    if reply:
        item = reply["essays" if prose else "drafts"]["q1"]
        if not item["needs_applicant"]:
            log["answer"] = item["answer"].strip() or None
            if not log["answer"]:
                log["error"] = "invalid"
            if prose and log["answer"]:
                facts = [
                    f
                    for f in person.facts.values()
                    if field.evidence is None or f.id in field.evidence
                ]
                log["claims"] = checks(log["answer"], facts, [app.company, app.role, *app.posting])
                log["cites"] = list({c["source"] for c in log["claims"] if "source" in c})
    return log
