import type { DraftEntry, ModelReply } from "@/types/wire"
import type { ModelResult } from "@/types/lab"
import type { FieldRow } from "./compare"

export function readingsByStage(result: ModelResult) {
  return [
    replyAsReading(result.run.reply),
    result.run.fallback ? null : result.run.ai,
    result.parser,
    result.run.combined,
  ]
}

/** The raw reply in a reading's shape, so it lines up in the same table. */
export function replyAsReading(reply: ModelReply | null) {
  if (!reply) return null
  const entries = reply.entries.map((e): DraftEntry => {
    const year_only: DraftEntry["year_only"] = []
    const month = (v: string | null, f: DraftEntry["year_only"][number]) => {
      if (v?.length !== 4) return v
      year_only.push(f)
      return `${v}-01`
    }
    return {
      ...e,
      link: null,
      section_name: null,
      start_month: month(e.start_month, "start_month"),
      end_month: month(e.end_month, "end_month"),
      award_date: month(e.award_date, "award_date"),
      year_only,
    }
  })
  return { entries, skills: reply.skills.map((s) => s.name) }
}

/** What each stage did to one field: reply, AI, parser, combined. */
export function stageNote(row: FieldRow, hasKey: boolean): string | null {
  const [reply, ai, rules, combined] = row.cells
  if (reply.status === "none") return null
  if (reply.value && !ai.value) return "Absent after validation"
  if (combined.status === "extra" && !ai.value) return "Added by the parser"
  if (!ai.value && combined.value) return "Filled by the parser"
  if (!hasKey) return null
  if (ai.status === "incorrect" && rules.status === "correct")
    return "Model's value kept over the parser's correct one"
  if (ai.status === "incorrect") return "Misread by the model"
  if (combined.status === "missing")
    return rules.value ? "The parser read it, but WorkIt did not take it" : "Missed by both"
  if (ai.status === "extra") return "Extra value in the AI reading"
  return null
}
