import { expect, test } from "vitest"
import { summarize } from "@/features/experiments/summary"
import { DEFAULT_CONFIG } from "@/lib/config"
import type { Evaluation, EvalItem } from "@/types/lab"

function summary(...items: Partial<EvalItem>[]) {
  const cells: EvalItem[] = items.map((item, index) => ({
    case: String(index),
    model: "a",
    status: "completed",
    attempt: 1,
    ...item,
  }))
  const job: Evaluation = {
    id: "job",
    created_at: 1,
    finished_at: 2,
    state: "done",
    cases: cells.map((item) => item.case),
    models: ["a"],
    labels: { a: "Model" },
    config: DEFAULT_CONFIG,
    git: null,
    items: Object.fromEntries(cells.map((item) => [item.case + "/a", item])),
  }
  return summarize(job)[0]
}

test("pool each reading's own fields and score failed AI as empty", () => {
  const result = summary(
    {
      ai: { right: 3, total: 4 },
      combined: { right: 4, total: 5 },
      by_section: { projects: [3, 4] },
      seconds: 1,
      cost_usd: 0.1,
    },
    {
      ai: null,
      status: "parser_fallback",
      combined: { right: 5, total: 5 },
      by_section: { projects: [0, 2] },
      cost_usd: null,
    },
    { status: "canceled" },
    { status: "running" },
  )
  expect(result).toMatchObject({
    done: 2,
    failed: 1,
    ai: 50,
    combined: 90,
    bySection: { projects: [3, 6] },
    seconds: 1,
    cost: null,
  })
})
test("no score for canceled work, no speed advantage for cache hits", () => {
  expect(summary({ status: "canceled" })).toMatchObject({ done: 0, ai: null, combined: null, cost: null })
  expect(
    summary(
      { cached: true, answered_by: "Backup", cost_usd: 0, seconds: null },
      { cost_usd: 0.03, seconds: 1.5 },
    ),
  ).toMatchObject({ cached: 1, backups: 1, seconds: 1.5, cost: 0.03 })
})
