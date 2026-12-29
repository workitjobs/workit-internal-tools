import { describe, expect, test } from "vitest"
import { compareReadings, compareWithHistory } from "@/lib/compare"
import { pct } from "@/lib/format"
import { durationOf, outcomeOf } from "@/lib/outcome"
import { pairEntries, same } from "@/lib/score"
import { readingOf } from "@/features/playground/columns"
import type { DraftEntry, Reading, RunWire } from "@/types/wire"

const entry = (title: string, section: DraftEntry["section"] = "projects"): DraftEntry => ({
  title,
  section,
  organization: null,
  organization_note: null,
  location: null,
  start_month: null,
  end_month: null,
  end_kind: null,
  degree: null,
  field_of_study: null,
  minors: [],
  concentration: null,
  gpa: null,
  gpa_scale: null,
  coursework: [],
  honors: null,
  link: null,
  tools: [],
  issuer: null,
  award_date: null,
  year_only: [],
  bullets: [],
  section_name: null,
})
const parser: Reading = { entries: [entry("Systems Lab")], skills: [], score: null }
const failed: RunWire = {
  preset: "one",
  model: "one",
  fallback: true,
  reason: "model_unavailable",
  ai: null,
  combined: parser,
  reply: null,
  seconds: { "rule-based": 0, AI: 0 },
  attempts: [{ model: "one", error: "interrupted" }],
}

describe("results", () => {
  test("a timeout cannot earn an AI score even when the parser succeeds", () => {
    expect(outcomeOf(failed)).toBe("timed_out")
    const trace = [{ id: "model", label: "Model call", ms: 2300, status: "error" as const }]
    expect(durationOf({ parser, run: { ...failed, trace } })).toEqual({ seconds: 2.3, cut: true })
    expect(readingOf({ parser, run: failed }, "combined")).toBe(parser)
    expect(readingOf({ parser, run: { ...failed, ai: parser } }, "ai")).toBeNull()
    expect(pct(null)).toBeNull()
    expect(pct({ right: 0, total: 0 })).toBeNull()
  })
  test("schema failures, empty readings and interruptions stay distinct", () => {
    expect(outcomeOf({ ...failed, reason: "wrong_shape", attempts: [] })).toBe("failed")
    expect(outcomeOf({ ...failed, reason: "nothing_backed", attempts: [] })).toBe("parser_fallback")
  })
  test("an upload without a key shows disagreement, never correctness", () => {
    const other = { entries: [entry("Systems Lab", "leadership")], skills: ["Go"] }
    const rows = compareReadings(null, [parser, other, null]).flatMap((g) => g.rows)
    expect(rows.filter((r) => r.different).map((r) => r.field)).toEqual(["section", "skill"])
    expect(rows.every((r) => r.cells[2].status === "none")).toBe(true)
    expect(rows.flatMap((r) => r.cells).some((c) => c.status === "correct")).toBe(false)
  })
  test("link normalization and one-to-one pairing follow WorkIt", () => {
    expect(same("link", "https://example.org/repo/", "example.org/repo")).toBe(true)
    expect(pairEntries([entry("Resume"), entry("Resume")], [entry("Resume")]).get(1)).toBe(0)
  })
})

describe("run history", () => {
  test("moving items or reordering bullets does not count as a change", () => {
    const project = { ...entry("Client portal"), bullets: ["Built reports", "Tested signup"] }
    const other = entry("Data warehouse")
    const before = { entries: [project, other], skills: ["SQL", "Python"] }
    const after = {
      entries: [other, { ...project, bullets: [...project.bullets].reverse() }],
      skills: ["Python", "SQL"],
    }
    const rows = compareWithHistory(null, [after], [before]).flatMap((g) => g.rows)
    expect(rows.filter((r) => r.different)).toEqual([])
  })
  test("lost fields are navigable without making two matching models disagree", () => {
    const before = { entries: [{ ...entry("Systems Lab"), tools: ["R"] }], skills: ["Python"] }
    const rows = compareWithHistory(null, [parser, parser, null], [before, null, parser]).flatMap(
      (g) => g.rows,
    )
    const changes = rows.filter((r) => r.different)
    expect(changes.map((r) => r.cells[0].before)).toEqual(["R", "Python"])
    expect(
      changes.every(
        (r) =>
          r.cells[0].status === "blank" && r.cells[1].before === undefined && r.cells[2].status === "none",
      ),
    ).toBe(true)
  })
  test("keyed changes preserve current scoring labels and ignore a missing prior reading", () => {
    const key = {
      entries: [{ section: "projects" as const, title: "Systems Lab", tools: ["R"] }],
      skills: [],
    }
    const after = { entries: [{ ...entry("Systems Lab"), tools: ["R"] }], skills: [] }
    const rows = compareWithHistory(key, [after, after], [parser, null]).flatMap((g) => g.rows)
    const changed = rows.filter((r) => r.different)
    expect(changed).toHaveLength(1)
    expect(changed[0].cells).toEqual([
      { value: "R", status: "correct", before: "" },
      { value: "R", status: "correct" },
    ])
  })
})
