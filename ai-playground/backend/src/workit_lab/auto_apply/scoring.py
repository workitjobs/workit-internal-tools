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


def scores(run, key):
    if not key:
        return None
    columns = {}
    for id, attempt in run["columns"].items():
        result = attempt["result"]
        fields = decisions = right = correct = critical = drafts = clean = failed = 0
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

            def accepted(value):
                return e.action in ("fill", "press") and any(
                    same(x, value) for x in [e.value, *e.accept]
                )

            if e.action == "ask":
                final = row["page"] is None and bool(row["handoff"]) and not row["lost"]
            elif e.action == "leave":
                final = row["page"] is None
            else:
                final = accepted(row["page"])
            refused = bool(row["refused"])
            right += int(final and not refused)
            wrong = False
            if call and not call["error"]:
                decisions += 1
                wrong = refused or not (
                    accepted(call["answer"])
                    or (e.action in ("ask", "leave") and call["answer"] is None)
                )
                correct += int(not wrong)
            if refused or (e.critical and (not final or wrong)):
                critical += 1
        if result.get("review") and result["review"]["call"]["error"]:
            failed += 1
        columns[id] = dict(
            status=attempt["status"],
            fields=dict(right=right, total=fields),
            decisions=dict(right=correct, total=decisions),
            drafts=dict(passed=clean, total=drafts),
            critical=critical,
            noReply=failed,
        )
    return columns
