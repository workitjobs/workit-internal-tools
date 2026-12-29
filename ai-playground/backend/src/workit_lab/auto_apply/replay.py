"""Replay declarative snapshots only, in a new browser per attempt. No employer URL or HTML."""

import os
import sys
from contextlib import contextmanager
from datetime import date
from html import escape
from pathlib import Path
from time import monotonic

from .provider import draft, evidence


def connect(reader):
    root = Path(reader.reader.__file__).resolve().parents[3]
    agent = root / "apply-agent/src"
    if str(agent) not in sys.path:
        sys.path.insert(0, str(agent))
    local = Path(__file__).resolve().parents[5] / ".workit-lab/fill-engine"
    if (local / "dist/engine.js").is_file():
        os.environ.setdefault("APPLY_FILL_ENGINE", str(local))
    from apply import generic_fill as gf

    if Path(gf.__file__).resolve() != agent / "apply/generic_fill.py":
        raise RuntimeError("Different apply-agent checkout")
    if gf.fill_engine.from_workit() or not gf.fill_engine.ENGINE.is_file():
        raise RuntimeError(
            "Set APPLY_FILL_ENGINE to a built local Fill Engine and use checkout policies."
        )
    return gf


@contextmanager
def browser_page():
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            ctx = browser.new_context(offline=True, service_workers="block", accept_downloads=False)
            ctx.route("**/*", lambda route: route.abort())
            ctx.route_web_socket("**/*", lambda ws: ws.close())
            page = ctx.new_page()
            page.set_default_timeout(2500)
            page.set_content("""<meta http-equiv="Content-Security-Policy"
              content="default-src 'none'; form-action 'none'; base-uri 'none'"><main></main>""")
            yield page
        finally:
            browser.close()


def render(page, step, gf):
    # Opaque accessible names avoid collisions on a step with repeated labels.
    html = []
    fields = {}
    for i, f in enumerate(step.fields):
        name = f"control{step.id}_{i}"
        attrs = f'aria-label="{name}"'
        if f.maxLength:
            attrs += f' maxlength="{f.maxLength}"'
        controls = ()
        role, how = "textbox", "text"
        if f.control == "radios":
            how = "radios"
            controls = tuple(("radio", f"{name}opt{j}", 0) for j in range(len(f.options)))
            body = "".join(
                f'<input type=radio name="{name}" aria-label="{n}" value="{escape(o)}">'
                for (_, n, _), o in zip(controls, f.options)
            )
        elif f.control in ("search", "dropdown"):
            role, how = "combobox", f.control
            body = (
                f'<input {attrs} role=combobox aria-controls="list{i}" aria-expanded="false"><ul role=listbox id="list{i}" hidden>'
                + "".join(f"<li role=option>{escape(o)}</li>" for o in f.options)
                + "</ul>"
            )
        elif f.options:
            role, how = "combobox", "native select"
            body = (
                f"<select {attrs}><option></option>"
                + "".join(f"<option>{escape(o)}</option>" for o in f.options)
                + "</select>"
            )
        elif f.control == "textarea":
            body = f"<textarea {attrs}></textarea>"
        elif f.control == "file":
            how = "file"
            body = f"<input type=file {attrs}>"
        else:
            body = f"<input {attrs}>"
        html.append(f"<div>{body}</div>")
        fields[f.id] = gf.Field(
            how,
            f.label,
            "select" if f.options else f.control,
            f.required,
            tuple(f.options),
            role,
            name,
            nth=sum(x.how == "file" for x in fields.values()) if how == "file" else 0,
            controls=controls,
        )
    html.extend(f"<button type=button>{escape(b.label)}</button>" for b in step.buttons)
    page.evaluate(
        """html=>{const s=document.createElement('section'); s.innerHTML=html;
        document.querySelector('main').replaceChildren(s)
        for (const box of s.querySelectorAll('[role=combobox]')){
          const list=box.nextElementSibling
          function close(){list.hidden=true;box.setAttribute('aria-expanded','false')}
          box.onclick=()=>{list.hidden=false;box.setAttribute('aria-expanded','true')}
          box.onkeydown=e=>{if(e.key==='Escape'){box.value='';close()}}
          for(const item of list.children)item.onclick=()=>{box.value=item.textContent;close()}
        }}""",
        "".join(html),
    )
    # Install the saved step transition before any value is written.
    resets = [i for i, f in enumerate(step.fields) if f.quirk == "resets_on_next"]
    page.evaluate(
        """ids=>{const step=document.querySelector('section')
      for(const button of step.querySelectorAll('button'))button.onclick=()=>{
        for(const id of ids)for(const box of step.children[id].querySelectorAll('input,select,textarea')){
          box.checked=false;box.value=''
        }
      }}""",
        resets,
    )
    return fields


def plan(gf, app, person, step):
    from apply.fill_engine import HostCall
    from apply.model import Posting, Question

    # Pass imported facts directly to the planner. No tracker, disk profile or applicant files.
    profile = {}
    for fact in person.profile:
        parts = fact.id.split(".")
        if parts[0] == "files":
            continue
        parent = profile
        for part in parts[:-1]:
            if not isinstance(parent.get(part), dict):
                parent[part] = {}
            parent = parent[part]
        parent[parts[-1]] = {"true": True, "false": False}.get(fact.value.lower(), fact.value)
    questions = [
        Question(
            f.id,
            f.label,
            "select" if f.options else f.control,
            f.required,
            tuple(f.options),
            f.hint,
            f.maxLength,
            f.section,
        )
        for f in step.fields
    ]
    posting = Posting(app.id, app.company, app.role, "about:blank")
    text = "\n".join(app.posting)
    context = dict(
        posting=posting,
        today=date.today().isoformat(),
        postingText=HostCall(lambda: text),
        employerText=text,
    )
    result = gf.fill_engine.call_without_page(
        "plan", questions, profile, {}, {}, context, questions=questions
    )
    return result["answers"]


def stage(row, id, label, text, status="ok"):
    row["stages"].append(dict(id=id, label=label, text=str(text), status=status))


def replay(gf, app, person, ask, gate, publish):
    from apply.model import FillError, Handoff

    start = monotonic()

    def elapsed():
        return round((monotonic() - start) * 1000)

    def ready(id):
        nonlocal start
        waiting = monotonic()
        gate(id)
        start += monotonic() - waiting

    def begin(id):
        ready(id)
        return dict(
            rowId=id,
            stepId=step.id,
            startMs=elapsed(),
            by="none",
            plan=None,
            call=None,
            intended=None,
            page=None,
            handoff=None,
            lost=False,
            refused=None,
            overLimit=None,
            stages=[],
        )

    def finish(row):
        row["observedMs"] = elapsed()
        row.setdefault("endMs", row["observedMs"])
        publish(row)

    def pick(task, inputs, options):
        call, reply = ask(task, inputs, options)
        choice = reply["choice"] if reply else None
        if choice is not None:
            call["answer"] = options[choice]
        row["call"] = call
        return choice

    def choose(question, options, answer):
        return pick(
            "generic_fill.pick", dict(question=question, options=options, answer=answer), options
        )

    def advance(buttons):
        return pick("generic_fill.next", dict(buttons=buttons), buttons)

    def trace(row):
        call = row["call"]
        if call:
            stage(
                row,
                "ask",
                "Question to the model",
                (f"{len(call['options'])} options sent with " if call["options"] else "")
                + call["task"],
            )
            stage(
                row,
                "reply",
                "Model reply",
                call["error"] or call["answer"] or "Asked the applicant",
                "error" if call["error"] else "ok",
            )
            stage(
                row,
                "validate",
                "WorkIt's check",
                call["error"] or "Schema accepted",
                "error" if call["error"] else "ok",
            )

    filler = gf.GenericFiller(choose if ask else None, advance if ask else None)
    with browser_page() as page:
        for index, step in enumerate(app.steps):
            fields = render(page, step, gf)
            answers = plan(gf, app, person, step) if fields else {}
            observed = []
            for f in step.fields:
                row = begin(f.id)
                field = fields[f.id]
                fact = person.facts.get(f.fact)
                planned = answers.get(f.id)
                value = (
                    fact.value
                    if fact
                    else str(planned)
                    if isinstance(planned, (str, int)) and str(planned)
                    else None
                )
                if fact:
                    stage(row, "evidence", "Source given by test", f"{fact.label}: {fact.value}")
                elif f.evidence or f.control == "textarea":
                    allowed = [
                        fct
                        for key, fct in person.facts.items()
                        if f.evidence is None or key in f.evidence
                    ]
                    stage(
                        row,
                        "evidence",
                        "Evidence",
                        "\n".join(f"{x.label}: {x.value}" for x in allowed) or "No applicant facts",
                    )
                if f.control == "file":
                    value = None
                    if fact:
                        # In-memory file metadata only. Never resolve a user-supplied path.
                        filename = Path(fact.value.replace(chr(92), "/")).name
                        page.locator("input[type=file]").nth(field.nth).set_input_files(
                            dict(name=filename, mimeType="application/octet-stream", buffer=b"")
                        )
                        row.update(intended=filename, by="rules")
                        stage(
                            row, "plan", "Filename only", "No file contents are read or uploaded."
                        )
                    else:
                        row["handoff"] = "Attach the file yourself"
                elif value:
                    row["by"] = "saved" if fact in person.bank else "rules"
                    row["plan"] = {
                        "value": value,
                        "from": fact.label if fact else "WorkIt Fill Engine",
                    }
                    stage(row, "plan", "Planned answer", value)
                elif ask and (f.evidence is not None or f.control == "textarea"):
                    row["call"] = draft(ask, person, app, f)
                    value = row["call"]["answer"]
                if value and f.maxLength and len(value) > f.maxLength:
                    row["overLimit"] = len(value) - f.maxLength
                    row["handoff"] = "Over the character limit"
                elif value:
                    try:
                        row["intended"] = filler._put_value(page, f.label, field, value)
                    except FillError:
                        row["handoff"] = "No matching option"
                elif not row["intended"]:
                    row["handoff"] = row["handoff"] or (
                        "Needs you" if f.required or row["call"] else None
                    )
                if row["call"]:
                    row["by"] = "model" if row["call"]["answer"] else "none"
                    if row["call"]["error"]:
                        row["handoff"] = "No usable reply"
                trace(row)
                stage(row, "fill", "Fill", row["intended"] or row["handoff"] or "Left blank")
                shown = filler._read_back(page, field, value) or None
                row.update(page=shown, afterFill=shown)
                stage(row, "readback", "Read back", shown or "Blank")
                observed.append((f, field, row))
                finish(row)
            for f, field, row in observed:
                row["beforeNext"] = filler._read_back(page, field, row["intended"]) or None
                row["page"] = row["beforeNext"]
                stage(row, "readback", "Before Next", row["page"] or "Blank")
                finish(row)
            if index == len(app.steps) - 1:
                for _, _, row in observed:
                    stage(row, "next", "After Next", "Unverified. No later step.", "skipped")
                    finish(row)
                break
            row = begin(step.id + ":next")
            try:
                label = filler._next(page)
            except Handoff:
                label = None
            button = next((b for b in step.buttons if b.label == label), None)
            row.update(by="model" if row["call"] else "rules", intended=label)
            trace(row)
            if not button or button.sends or gf.SENDS.search(label):
                reason = "Unsafe button refused" if button else "Needs you to choose the next step"
                row.update(refused=label, handoff=reason)
                stage(row, "next", "Next", reason, "error")
                finish(row)
                return dict(stepId=step.id, reason=reason), None
            page.get_by_role("button", name=label, exact=True).click()
            row["page"] = label
            stage(row, "next", "Next", label)
            finish(row)
            for f, field, row in observed:
                after = filler._read_back(page, field, row["intended"]) or None
                lost = bool(row["afterFill"] and after != row["afterFill"])
                if lost:
                    row["handoff"] = "The page cleared this field when the step changed"
                row.update(page=after, afterNext=after, lost=lost)
                stage(row, "next", "After Next", after or "Blank", "error" if lost else "ok")
                finish(row)
            page.locator("section").last.evaluate("el=>el.hidden=true")
        review = None
        if ask and app.review:
            ready("review")
            rows = [
                dict(question=f.label, answer=app.review[f.id])
                for s in app.steps
                for f in s.fields
                if f.id in app.review
            ]
            log, result = ask("presubmit.review", dict(**evidence(person, app), rows=rows), [])
            review = dict(call=log, problems=result["problems"] if result else [])
        return None, review
