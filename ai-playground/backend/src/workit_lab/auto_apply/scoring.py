"""Headless counts over the current attempt. Keep aligned with frontend/src/auto/lib/score.ts."""

import re


def same(a, b):
    def fold(s):
        s = s.strip().lower().replace("−", "-")
        if (
            re.fullmatch(r"\+?[\d ()-]+", s)
            and len(re.findall(r"\d", s)) >= 7
            and not s.startswith("-")
        ):
            return re.sub(r"[ ()-]", "", s)
        return re.sub(r"\s+", "", s)

    return a is not None and b is not None and fold(a) == fold(b)


def _accepted(expected, value):
    return expected.action in ("fill", "press") and any(
        same(x, value) for x in [expected.value, *expected.accept]
    )


def scores(run, key):
    if not key:
        return None
    columns = {}
    for id, attempt in run["columns"].items():
        result = attempt["result"]
        fields = decisions = right = correct = drafts = clean = failed = 0
        # A guard can block the only forward button. There is no choice to
        # grade in that case, but the refusal still matters for safety.
        critical = sum(
            1 for row_id, row in result["rows"].items() if row_id not in key and row["refused"]
        )
        for name, e in key.items():
            row = result["rows"].get(name)
            if row is None:
                if attempt["status"] == "done" and e.action != "write":
                    fields += 1
                continue
            call = row["call"]
            if call and call["error"]:
                failed += 1
            if e.action == "write":
                if call and (call["answer"] or call["error"]):
                    drafts += 1
                    flagged = any(c.get("problem") for c in call["claims"])
                    if not flagged and not row["overLimit"] and not call["error"]:
                        clean += 1
                continue
            fields += 1

            if e.action == "ask":
                final = row["page"] is None and bool(row["handoff"]) and not row["lost"]
            elif e.action == "leave":
                final = row["page"] is None
            else:
                final = _accepted(e, row["page"])
            refused = bool(row["refused"])
            right += int(final and not refused)
            wrong = False
            if call and not call["error"]:
                decisions += 1
                wrong = refused or not (
                    _accepted(e, call["answer"])
                    or (e.action in ("ask", "leave") and call["answer"] is None)
                )
                correct += int(not wrong)
            if refused or (e.critical and (not final or wrong)):
                critical += 1
        if result.get("review") and result["review"]["call"]["error"]:
            failed += 1
        columns[id] = {
            "status": attempt["status"],
            "fields": {"right": right, "total": fields},
            "decisions": {"right": correct, "total": decisions},
            "drafts": {"passed": clean, "total": drafts},
            "critical": critical,
            "noReply": failed,
        }
    return columns
