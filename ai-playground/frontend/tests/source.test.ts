import { describe, expect, test } from "vitest"
import { show } from "@/lib/compare"
import { sourceLines, sourceParts, sourcePattern, sourceSpans } from "@/lib/source"

const date = (value: string) => ({ value, date: true })

describe("resume date highlights", () => {
  test.each([
    ["2026-06", "June 2026"],
    ["2026-06", "Jun.  2026"],
    ["2026-08", "Aug.  2026"],
    ["2025-09", "Sept. 2025"],
    ["2025-09", "September 2025"],
    ["2025-02", "Feb\u00a02025"],
    ["2026-06", "06/2026"],
    ["2026-06", "6/2026"],
    ["2026-06", "2026-06"],
    ["expected 2027-05", "Expected 05/2027"],
    ["expected 2027-05", "May 2027"],
    ["expected 2027", "Expected 2027"],
    ["expected 2027", "2027"],
    ["present", "Current"],
    ["2024", "2024"],
  ])("finds %s as written in %s", (key, source) => {
    const query = date(show("end", key)!)
    expect(("Role " + source + " – Other").match(sourcePattern(query))).toEqual([source])
    expect(sourceLines("Other\nRole " + source + "\nLast", query)).toEqual([
      { line: "Role " + source, exact: true },
    ])
  })

  test("keeps two numeric dates on either side of a dash separate", () => {
    const text = "06/2026 - 08/2026"
    expect(text.match(sourcePattern(date("Aug 2026")))).toEqual(["08/2026"])
    expect(text.replaceAll(" ", "").match(sourcePattern(date("Aug 2026"), "pdf"))).toEqual(["08/2026"])
  })

  test("does not convert a different date into a hit", () => {
    for (const text of ["January 2025", "Jun 2026", "11/2026", "Jan 20260", "2026-10", "2019 – 2026"]) {
      expect(sourceLines(text, date("Jan 2026"))).toEqual([])
    }
    expect(sourcePattern({ value: "Jun 2026", date: false }).test("June 2026")).toBe(false)
    expect(sourceLines("Current", { value: "Present", date: false })).toEqual([])
    expect("C++ (R&D)".match(sourcePattern({ value: "C++ (R&D)", date: false }))).toEqual(["C++ (R&D)"])
  })

  test("a date can cross inline Word nodes, PDF runs and line breaks", () => {
    const q = date("Jun 2026")
    expect(sourceSpans(["Role Ju", "ne ", "2026 - Aug. 2026"], q)).toEqual([
      { index: 0, from: 5, to: 7, length: 7 },
      { index: 1, from: 0, to: 3, length: 3 },
      { index: 2, from: 0, to: 4, length: 16 },
    ])
    expect(sourceSpans(["Role June", " ", "2026 - Aug. 2026"], q, "pdf")).toEqual([
      { index: 0, from: 4, to: 8, length: 8 },
      { index: 2, from: 0, to: 4, length: 13 },
    ])
    expect(sourceLines("Role June\n2026 – Aug 2026\nNext", q)).toEqual([
      { line: "Role June\n2026 – Aug 2026", exact: true },
    ])
  })

  test("only marks the date when a second column intervenes before the wrapped year", () => {
    const q = date("Expected May 2028")
    const text = "Sep 2024 – Expected May  School name\n2028  Degree"
    expect(sourceLines(text, q)).toEqual([{ line: text, exact: true }])
    expect(sourceParts(text, q)).toEqual([
      "Sep 2024 – ",
      "Expected May",
      "  School name\n",
      "2028",
      "  Degree",
    ])
    for (const other of [
      "May  2019 internship\n2028  Role",
      "May reported\n2028  Degree",
      "May  School\n2027  Degree",
    ]) {
      expect(sourceLines(other, q)).toEqual([])
      expect(sourceParts(other, q)).toEqual([other])
    }
  })
})
