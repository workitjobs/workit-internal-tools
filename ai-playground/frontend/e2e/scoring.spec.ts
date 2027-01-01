import { test, expect } from "@playwright/test"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { compareReadings } from "../src/lib/compare"
import type { AnswerKey, CompareResponse } from "../src/types/wire"

const dataset = path.resolve(process.env.WORKIT_BACKEND ?? "../../../workit/backend", "data/reading_set")

test("field alignment matches WorkIt's actual scorer on the standard set", async ({ request }) => {
  const { cases } = await (await request.get("/resume")).json()
  for (const id of cases) {
    if (id.startsWith("session-")) continue
    const key: AnswerKey = JSON.parse(await readFile(path.join(dataset, id + ".json"), "utf8"))
    const response = await request.post("/resume/compare", { form: { case: id } })
    expect(response.ok(), id).toBeTruthy()
    const { parser }: CompareResponse = await response.json()
    const groups = compareReadings(key, [parser])
    const byField: Record<string, [number, number]> = {}
    for (const group of groups) {
      const matched = group.rows.some((r) => r.field === "section" && r.cells[0].status !== "missing")
      for (const row of group.rows) {
        if (!row.scored || (!matched && row.expected == null)) continue
        const counts = (byField[row.field] ??= [0, 0])
        counts[1]++
        if (["correct", "blank"].includes(row.cells[0].status)) counts[0]++
      }
    }
    expect(byField, id).toEqual(parser.score?.by_field)
  }
})
