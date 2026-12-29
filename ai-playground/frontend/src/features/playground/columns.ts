import { useMemo } from "react"
import { type RowGroup, compareWithHistory, compareReadings } from "@/lib/compare"
import { modelFor } from "@/lib/models"
import { useCurrent, useLab } from "@/store/lab"
import type { Experiment, LabModel, ModelResult, ModelRunState, ReadingMode } from "@/types/lab"
import type { AnswerKey, Reading } from "@/types/wire"

export interface ParserColumn {
  kind: "parser"
  id: "parser"
  reading: Reading | null
}
export interface ModelColumn {
  kind: "model"
  id: string
  model: LabModel
  /** null when this model was added after the run */
  state: ModelRunState | null
  /** Previous results are display-only while waiting or if no replacement arrived. */
  shown: ModelResult | null
  stale: boolean
  /** The AI gave nothing, so any reading here is the parser's */
  fallback: boolean
  reading: Reading | null
}
export type Column = ParserColumn | ModelColumn

export function readingOf(result: ModelResult | null, mode: ReadingMode): Reading | null {
  if (!result) return null
  if (mode === "rules") return result.parser
  if (mode === "combined") return result.run.combined
  return result.run.fallback ? null : result.run.ai
}

export interface Comparison {
  experiment: Experiment | null
  answer: AnswerKey | null
  columns: Column[]
  groups: RowGroup[]
  baseline: Experiment | null
}

export function useComparison(): Comparison {
  const experiment = useCurrent()
  const baseline = useLab((s) => s.experiments.find((e) => e.id === experiment?.baselineId) ?? null)
  const catalog = useLab((s) => s.models)
  const mode = useLab((s) => s.mode)
  const selected = useLab((s) => s.selected)
  const showParser = useLab((s) => s.showParser)
  return useMemo<Comparison>(() => {
    const answer = experiment?.answer ?? null
    const parser: ParserColumn = { kind: "parser", id: "parser", reading: experiment?.parser ?? null }
    const models = selected.map((id): ModelColumn => {
      const state = experiment?.models[id] ?? null
      const shown = state?.result ?? state?.previous ?? null
      const fallback = !!shown?.run.fallback
      return {
        kind: "model",
        id,
        model: modelFor(id, catalog, experiment),
        state,
        shown,
        stale: !state?.result && !!state?.previous,
        fallback,
        reading: readingOf(shown, mode),
      }
    })
    const columns: Column[] =
      mode === "rules" || !models.length ? [parser] : showParser ? [parser, ...models] : models
    const current = columns.map((c) => c.reading)
    const previous =
      baseline && baseline.source.id === experiment?.source.id
        ? columns.map((c) => {
            if (c.kind === "parser") return baseline.parser
            const prior = baseline.models[c.id]?.result
            if (c.stale || !prior || prior.run.model !== c.model.model) return null
            return readingOf(prior, mode)
          })
        : null
    const groups = !experiment
      ? []
      : previous
        ? compareWithHistory(answer, current, previous)
        : compareReadings(answer, current)
    return { experiment, answer, columns, groups, baseline }
  }, [experiment, baseline, mode, selected, showParser, catalog])
}

export function emptyResults(data: Comparison) {
  if (!data.experiment?.finished) return "Results appear here as each reading finishes."
  if (data.columns.every((c) => c.kind === "model" && !c.reading))
    return "No AI reading available. Retry a model or select Rule-based to see the parser."
  return "No fields were extracted in this reading."
}
