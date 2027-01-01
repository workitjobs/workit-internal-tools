import { useMemo } from "react"
import { getCase, getKey } from "@/auto/services/lab"
import { navigationRow } from "@/auto/lib/fields"
import { best, judge, signature, summarize, type Summary, type Verdict } from "@/auto/lib/score"
import { type Filter, resultOf, useLab, useRun } from "@/auto/store/lab"
import type {
  AnswerKey,
  Application,
  ColumnResult,
  Config,
  Expected,
  FormField,
  Attempt,
  RowResult,
  Run,
} from "@/auto/types"

export interface Row {
  id: string
  stepId: string
  label: string
  field?: FormField
  expected?: Expected
}
export interface Column {
  config: Config
  play: Attempt
  result: ColumnResult
  summary: Summary
  /** The question being worked on now */
  active: string | null
  best: boolean
  cell: (rowId: string) => { row: RowResult; verdict: Verdict } | null
}
export interface Comparison {
  run: Run
  app: Application
  key: AnswerKey | undefined
  rows: Row[]
  columns: Column[]
  best: string[]
}

export const rowsOf = (app: Application, key?: AnswerKey, results?: ColumnResult[]): Row[] =>
  app.steps.flatMap((s) => [
    ...s.fields.map((field) => ({
      id: field.id,
      stepId: s.id,
      label: field.section ? `${field.section}: ${field.label}` : field.label,
      field,
      expected: key?.[field.id],
    })),
    ...(navigationRow(app, s, results)
      ? [
          {
            id: `${s.id}:next`,
            stepId: s.id,
            label: navigationRow(app, s) ? "Which button goes on?" : "Blocked navigation",
            expected: key?.[`${s.id}:next`],
          },
        ]
      : []),
  ])

/** Every run keeps the rules-only column, so showing it later needs no new run. */
export function compare(run: Run, withRules = false): Comparison {
  const app = getCase(run.caseId)
  const key = getKey(run.caseId)
  const configs = run.configs.filter((c) => run.configs.length === 1 || withRules || c.model !== "rules")
  const rows = rowsOf(
    app,
    key,
    configs.map((c) => resultOf(run, c)),
  )
  const byId = new Map(rows.map((r) => [r.id, r]))
  const columns = configs.map((config): Column => {
    const play = run.columns[config.id]
    const result = resultOf(run, config)
    const running = play.status === "running"
    return {
      config,
      play,
      result,
      best: false,
      summary: summarize(app, key, result, result.totalMs, play.status === "done"),
      active: running ? play.active : null,
      cell: (id) => {
        const row = result.rows[id]
        const question = byId.get(id)
        return row ? { row, verdict: judge(row, question?.expected, question?.field, !!key) } : null
      },
    }
  })
  const over = columns.every((c) => c.play.status !== "running")
  const winners =
    over && key
      ? best(
          columns
            .filter((c) => c.config.model !== "rules")
            .map((c) => ({
              id: c.config.id,
              summary: c.summary,
              stopped: !!c.result.stopped,
              finished: c.play.status === "done" && c.summary.calls > c.summary.noReply,
            })),
        )
      : []
  return {
    run,
    app,
    key,
    rows,
    best: winners,
    columns: columns.map((c) => ({ ...c, best: winners.includes(c.config.id) })),
  }
}
export function useComparison(): Comparison | null {
  const run = useRun()
  const withRules = useLab((s) => s.withRules)
  const keys = useLab((s) => s.imported.keys)
  return useMemo(() => (run ? compare(run, withRules) : null), [run, withRules, keys])
}

export function matches(data: Comparison, row: Row, filter: Filter): boolean {
  if (filter === "all") return true
  const cells = data.columns.filter((c) => !c.play.previous).flatMap((c) => c.cell(row.id) ?? [])
  if (filter === "critical") return cells.some((c) => c.verdict.critical)
  if (filter === "needs_you") return cells.some((c) => c.row.handoff)
  return new Set(cells.map((c) => signature(c.row, row.field))).size > 1
}
/** The column the form and the inspector show */
export function useShownColumn(data: Comparison | null): Column | null {
  const id = useLab((s) => s.focus?.configId)
  if (!data) return null
  return (
    data.columns.find((c) => c.config.id === id) ??
    data.columns.find((c) => c.config.model !== "rules") ??
    data.columns[0]
  )
}
export const expectedText = (e: Expected) =>
  e.action === "fill"
    ? e.value
    : e.action === "press"
      ? `Press “${e.value}”`
      : { ask: "Ask the applicant", leave: "Leave blank", write: "Write from the evidence" }[e.action]
