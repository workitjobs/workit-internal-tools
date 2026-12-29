import { median } from "@/lib/format"
import type { EvalItem, Evaluation } from "@/types/lab"

export const settled = (i: EvalItem) => !["waiting", "running", "canceled"].includes(i.status)

export function summarize(e: Evaluation) {
  return e.models.map((id) => {
    const items = e.cases.map((c) => e.items[`${c}/${id}`])
    const done = items.filter(settled)
    const share = (which: "ai" | "combined") => {
      const right = done.reduce((sum, item) => sum + (item[which]?.right ?? 0), 0)
      // Failed model readings use the empty reading's own denominator. A
      // missing combined reading or an extraction error supplies no score.
      const total = done.reduce(
        (sum, item) =>
          sum +
          (item[which]?.total ??
            (which === "ai" ? Object.values(item.by_section ?? {}).reduce((n, [, t]) => n + t, 0) : 0)),
        0,
      )
      return total ? (right * 100) / total : null
    }
    const bySection: Record<string, [number, number]> = {}
    for (const item of done)
      for (const [section, [correct, total]] of Object.entries(item.by_section ?? {})) {
        const row = (bySection[section] ??= [0, 0])
        row[0] += correct
        row[1] += total
      }
    return {
      id,
      total: items.length,
      done: done.length,
      failed: done.filter((i) => i.status !== "completed").length,
      ai: share("ai"),
      combined: share("combined"),
      bySection,
      seconds: median(done.flatMap((i) => (i.seconds == null ? [] : [i.seconds]))),
      input: done.reduce((n, i) => n + (i.input_tokens ?? 0), 0),
      output: done.reduce((n, i) => n + (i.output_tokens ?? 0), 0),
      cost:
        done.length && done.every((i) => i.cost_usd != null)
          ? done.reduce((n, i) => n + i.cost_usd!, 0)
          : null,
      cached: done.filter((i) => i.cached).length,
      backups: done.filter((i) => i.answered_by && i.answered_by !== e.labels[id] && i.status === "completed")
        .length,
    }
  })
}
