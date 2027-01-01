import type {
  RunConfig,
  GitContext,
  TraceStage,
  AnswerKey,
  CatalogModel,
  Preview,
  Reading,
  RunWire,
} from "./wire"

export type ReadingMode = "ai" | "combined" | "rules"
export type ResultView = "structured" | "fields" | "json" | "response" | "metrics"
export type RunStatus =
  "waiting" | "running" | "completed" | "failed" | "timed_out" | "parser_fallback" | "canceled"

export interface LabModel extends CatalogModel {
  name: string
  provider: string
}

interface DocumentView extends Preview {
  id: string
  url: string
}

export type Source =
  { type: "case"; doc: DocumentView } | { type: "upload"; doc: DocumentView; original: File }

export interface ModelResult {
  git?: GitContext | null
  run: RunWire
  parser: Reading
}

export interface ModelRunState {
  /** Explicit instruction override. Captured document prompts are never persisted. */
  system_prompt?: string | null
  previousPrompt?: string | null
  model: LabModel
  status: RunStatus
  startedAt: number | null
  /** Only this attempt's response can contribute metrics or a baseline. */
  result: ModelResult | null
  error: string | null
  /** Display only, until a rerun returns a replacement reading. */
  previous: ModelResult | null
}

/** Only this snapshot goes into history. No File, blob URL or document text. */
export interface Experiment {
  config: RunConfig
  git: GitContext | null
  trace?: TraceStage[]
  id: string
  name: string
  createdAt: number
  source: { type: "case" | "upload"; id: string; file: string }
  answer: AnswerKey | null
  modelIds: string[]
  baselineId: string | null
  parser: Reading | null
  parserError: string | null
  models: Record<string, ModelRunState>
  finished: boolean
}

export type InspectorTab = "prompt" | "trace" | "field"
export interface EvalItem {
  case: string
  model: string
  attempt: number
  status: RunStatus
  ai?: { right: number; total: number } | null
  combined?: { right: number; total: number }
  by_section?: Record<string, [number, number]>
  seconds?: number | null
  input_tokens?: number
  output_tokens?: number
  cost_usd?: number | null
  cached?: boolean
  answered_by?: string | null
  reason?: string | null
  error?: string
}
export interface Evaluation {
  id: string
  state: "running" | "canceled" | "done"
  created_at: number
  finished_at: number | null
  cases: string[]
  models: string[]
  labels: Record<string, string>
  items: Record<string, EvalItem>
  config: RunConfig
  git: GitContext | null
}
