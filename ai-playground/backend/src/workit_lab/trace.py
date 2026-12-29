"""Non-overlapping measured boundaries. WorkIt owns the steps inside each boundary."""


def stage(id, label, seconds, status="ok", **detail):
    return {"id": id, "label": label, "ms": round(1000 * max(0, seconds), 3), "status": status, **detail}


def extraction(seconds, doc, text):
    return stage(
        "extract",
        "Extract document text",
        seconds,
        input=f"{doc.name} · {len(doc.data)} bytes",
        output=f"{len(text)} characters",
        note=f"{doc.suffix[1:].upper()} · {len(text)} characters",
    )


def pipeline(extract, started, model, reading, finished, attempts, score_seconds, keyed):
    rules = reading.seconds["rule-based"]
    start = model.started or finished
    end = model.finished or start
    attempt_notes = [
        f"{a.get('model', model.preset)} · {a.get('error', 'answered')} · "
        + (f"{a['seconds']:.2f}s" if "seconds" in a else "interrupted")
        for a in attempts
    ]
    endpoint_state = "skipped" if not model.started else "error" if model.last is None else "ok"
    return [
        extract,
        stage(
            "parser", "Rule-based parser", rules, output=f"{len(reading.entries['rule-based'])} entries"
        ),
        stage(
            "prepare",
            "Prepare model input",
            start - started - rules,
            note="WorkIt normalizes text and prepares its model reading.",
        ),
        stage(
            "model",
            "Reuse cached reply" if model.cached else "Model call and schema check",
            end - start,
            endpoint_state,
            note="No provider call" if model.cached else f"{len(attempts)} provider attempts",
            output="\n".join(attempt_notes) or "No provider attempts",
        ),
        stage(
            "merge",
            "Check entries and combine readings",
            finished - end,
            "warn" if reading.ai_failed else "ok",
            note=f"Parser fallback · {reading.reason}"
            if reading.ai_failed
            else "Model reading accepted",
            output=f"{len(reading.entries['AI'])} AI entries · {len(reading.entries['combined'])} combined",
        ),
        stage(
            "score",
            "Score readings",
            score_seconds,
            "ok" if keyed else "skipped",
            note="WorkIt answer key" if keyed else "No answer key",
        ),
    ]
