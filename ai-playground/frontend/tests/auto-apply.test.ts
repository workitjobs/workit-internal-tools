import { expect, test } from "vitest"
import { draftParts, reviewFieldId } from "@/auto/lib/fields"
import { judge, best, signature, summarize } from "@/auto/lib/score"
import type { Application, RowResult, ModelCall, ColumnResult, FormField } from "@/auto/types"
const expected = { action: "fill", value: "Yes", why: "From applicant", critical: true } as const
const call = {
  answer: "Yes",
  claims: [],
  attempts: [],
  inputTokens: 5,
  outputTokens: 2,
  ms: 10,
  error: null,
} as unknown as ModelCall
const row = { call, page: "Yes", intended: "Yes", by: "model", endMs: 50 } as RowResult
const reset = { ...row, page: null, lost: true, handoff: "Cleared" }
const app = { steps: [{ fields: [{ id: "one" }, { id: "two" }], buttons: [] }] } as unknown as Application
const col = { rows: { one: row } } as unknown as ColumnResult
const key = { one: expected, two: expected }
test("page reset and model decision have separate verdicts", () => {
  expect(judge(reset, expected)).toMatchObject({ decision: "right", final: false, cause: "page" })
  expect(judge({ ...reset, call: { ...call, answer: "No" } }, expected)).toMatchObject({
    decision: "wrong",
    final: false,
    cause: "model",
  })
})
test("a saved or rules answer never earns decision credit", () => {
  for (const by of ["rules", "saved"] as const)
    expect(judge({ ...row, by, call: null }, expected)).toMatchObject({ decision: null, final: true })
  expect(
    judge({ ...row, by: "saved", call: { ...call, error: "timeout", answer: null } }, expected),
  ).toMatchObject({ decision: "no_reply", final: true, cause: "model" })
})
test("handoffs distinguish explicit asks from provider failures", () => {
  const ask = { action: "ask", why: "unknown" } as const
  const handoff = { ...row, call: { ...call, answer: null }, handoff: "Needs you", page: null }
  expect(judge(handoff, ask).decision).toBe("right")
  expect(judge({ ...handoff, call: { ...call, error: "invalid" } }, ask).decision).toBe("no_reply")
  expect(judge(reset, ask).final).toBe(false)
})
test("only finished runs count unreached fields", () => {
  expect(summarize(app, key, col, 50, true).final).toEqual({ right: 1, total: 2 })
  expect(summarize(app, key, col, 50, false).final).toEqual({ right: 1, total: 1 })
})
test("refusing a lone sending button counts once without adding a field or decision", () => {
  const application = { ...app, steps: [{ ...app.steps[0], id: "about" }] }
  const blocked = { ...row, rowId: "about:next", call: null, page: null, refused: "Continue" }
  const result = { ...col, rows: { ...col.rows, "about:next": blocked } }
  const summary = summarize(application, key, result, 50, true)
  expect(summary).toMatchObject({
    critical: 1,
    final: { right: 1, total: 2 },
    decisions: { right: 1, total: 1 },
  })
  expect(summarize(application, undefined, result, 50, true)).toMatchObject({ critical: 0, toReview: 1 })
  const choice = { ...application, navigationRows: ["about:next"] }
  const press = { action: "press", value: "Next", why: "Safe", critical: true } as const
  expect(summarize(choice, { ...key, "about:next": press }, result, 50, true).critical).toBe(1)
})
test("no key gives no scores and differences include failures", () => {
  expect(judge(reset)).toMatchObject({ decision: null, final: null, cause: "page" })
  expect(judge(row, undefined, { control: "textarea" } as FormField).draft).toBeNull()
  expect(signature(row)).not.toBe(signature({ ...row, call: { ...call, error: "timeout" } }))
})
test("only completed reviewers qualify and ties stay visible", () => {
  const entry = { summary: summarize(app, key, col, 50, true), finished: true }
  expect(
    best([
      { id: "a", ...entry },
      { id: "b", ...entry },
      { id: "c", ...entry, stopped: true },
    ]),
  ).toEqual(["a", "b"])
  expect(
    best([
      { id: "a", ...entry, stopped: true },
      { id: "b", ...entry, stopped: true },
    ]),
  ).toEqual([])
})
test("prose is measured by length and evidence only", () => {
  const write = { action: "write", why: "draft" } as const
  expect(judge({ ...row, overLimit: 1 }, write)).toMatchObject({
    draft: "problem",
    decision: null,
    final: null,
  })
  expect(
    judge({ ...row, call: { ...call, claims: [{ quote: "52", problem: "No source" }] } }, write).critical,
  ).toBe(false)
})

import fixture from "../../backend/tests/auto-score.json"
import { same } from "@/auto/lib/fields"
import { parseBundle } from "@/auto/lib/importTests"
import type { AnswerKey } from "@/auto/types"

test("navigation, optional blanks and meaningful punctuation agree with the server", () => {
  for (const [a, b, ok] of fixture.same) expect(same(String(a), String(b))).toBe(ok)
  const application = {
    navigationRows: fixture.navigationRows,
    steps: [
      {
        id: "about",
        fields: [{ id: "language" }, { id: "optional" }],
        buttons: fixture.labels.map((label) => ({ label })),
      },
    ],
  } as unknown as Application
  const answers = Object.fromEntries(
    fixture.rows.map(([id, action, value]) => [
      id!,
      { action, value, why: "test", critical: action === "leave" },
    ]),
  ) as AnswerKey
  const rows = Object.fromEntries(
    fixture.rows.map(([id, , , answer]) => [id!, { ...row, call: { ...call, answer }, page: answer }]),
  )
  const s = summarize(application, answers, { ...col, rows }, 50, true)
  expect({ fields: s.final, decisions: s.decisions, critical: s.critical, noReply: s.noReply }).toEqual(
    fixture.scores,
  )
})
test("import leaves navigation authority to the API", () => {
  const data = {
    applications: [
      {
        id: "a",
        company: "Example",
        role: "Intern",
        difficulty: "Easy",
        layout: "Multi",
        posting: [],
        applicantId: "p",
        steps: [
          {
            id: "about",
            title: "About",
            fields: [],
            buttons: fixture.labels.map((label, i) => ({ id: String(i), label, sends: i === 2 })),
          },
          {
            id: "end",
            title: "End",
            fields: [{ id: "name", control: "text", label: "Name", required: true }],
            buttons: [],
          },
        ],
      },
    ],
    keys: {
      a: {
        "about:next": { action: "press", value: "Continue", why: "Safe" },
        name: { action: "ask", why: "unknown" },
      },
    },
  }
  expect(
    parseBundle(JSON.stringify(data), {
      applications: [],
      applicants: [
        { id: "p", resume: [], profile: [], bank: [], unknowns: [], name: "Test", summary: "Test" },
      ],
    }).ok,
  ).toBe(true)
})
test("a review failure contributes time, tokens and errors, never a decision", () => {
  const review = {
    call: { ...call, error: "timeout" as const, attempts: [{ error: "timeout" as const, ms: 10 }] },
    problems: [],
  }
  expect(summarize(app, key, { ...col, review }, 50, true)).toMatchObject({
    calls: 2,
    noReply: 1,
    timeouts: 1,
    inputTokens: 10,
    outputTokens: 4,
    modelMs: 20,
    decisions: { total: 1, right: 1 },
  })
})
test("literal flags do not break ties, including in unscored summaries", () => {
  const s = summarize(app, key, col, 50, true)
  expect(
    best([
      { id: "x", summary: s, finished: true },
      { id: "y", summary: { ...s, drafts: { right: 1, total: 1 } }, finished: true },
    ]),
  ).toEqual(["x", "y"])
  const blocked = { ...row, refused: "Send" }
  expect(summarize(app, undefined, { ...col, rows: { one: blocked } }, 50, true)).toMatchObject({
    critical: 0,
    toReview: 1,
  })
})

test("final review never assigns a finding to an ambiguous field", () => {
  const home = { id: "home", label: "City" }
  const office = { id: "office", label: "City" }
  expect(reviewFieldId("CITY: wrong", [home])).toBe("home")
  expect(reviewFieldId("City: wrong", [home, office])).toBeNull()
  expect(reviewFieldId("Check this value", [home])).toBeNull()
  expect(reviewFieldId("Check electricity usage", [home])).toBeNull()
})

test("repeated draft claims mark each mention in reading order", () => {
  const claim = { quote: "Google", problem: "No literal match" }
  const parts = draftParts("Google hired me. I left Google.", [claim, claim])
  expect(parts.filter((p) => p.claim)).toHaveLength(2)
  expect(parts.map((p) => p.text).join("")).toBe("Google hired me. I left Google.")
})
