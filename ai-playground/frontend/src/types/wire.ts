/**
 * What the local API returns today (ai-playground/backend, GET /resume and
 * POST /resume/compare). Field names follow WorkIt's DraftEntry and Score.
 */
export type Section =
  "education" | "experience" | "projects" | "leadership" | "awards" | "certifications" | "custom"
export type EndKind = "month" | "present" | "expected"
export type YearOnly = "start_month" | "end_month" | "award_date"

export interface DraftEntry {
  section: Section
  title: string
  organization: string | null
  organization_note: string | null
  location: string | null
  /** YYYY-MM */
  start_month: string | null
  end_month: string | null
  end_kind: EndKind | null
  degree: string | null
  field_of_study: string | null
  minors: string[]
  concentration: string | null
  gpa: number | null
  gpa_scale: number | null
  coursework: string[]
  honors: string | null
  link: string | null
  tools: string[]
  issuer: string | null
  award_date: string | null
  year_only: YearOnly[]
  bullets: string[]
  section_name: string | null
}

export interface Score {
  right: number
  total: number
  entries_found: number
  entries: number
  extra_entries: number
  extra_lines: number
  skills_found: number
  skills: number
  extra_skills: number
  by_field: Record<string, [right: number, total: number]>
  misses: string[]
}

export interface Reading {
  entries: DraftEntry[]
  skills: string[]
  canonical_skills?: string[]
  /** null when the document has no answer key */
  score: Score | null
}

/** The model's reply after it passed the JSON schema, before any check against the text. */
export interface ModelReply {
  entries: ModelEntry[]
  skills: { name: string; group: string | null }[]
}
export type ModelEntry = Omit<DraftEntry, "link" | "year_only" | "section_name">

export type FallbackReason =
  "timeout" | "nothing_backed" | "wrong_shape" | "model_unavailable" | "no_text" | "no_uses_left"

export interface Attempt {
  model: string
  seconds?: number
  input_tokens?: number
  output_tokens?: number
  /** Exception name, or "interrupted" when the wait ran out mid-call */
  error?: string
}

export interface RunWire {
  cached?: boolean
  trace?: TraceStage[]
  prompt?: Prompt
  cost_usd?: number | null
  answered_by?: string | null
  preset: string
  model: string
  fallback: boolean
  reason: FallbackReason | null
  /** null when no model replied */
  ai: Reading | null
  combined: Reading
  reply: ModelReply | null
  seconds: { "rule-based": number; AI: number }
  attempts: Attempt[]
}

export interface CompareResponse {
  trace?: TraceStage[]
  git: GitContext | null
  parser: Reading
  runs: RunWire[]
}

export interface CatalogModel {
  price?: { input: number; output: number } | null
  id: string
  model: string
  configured: boolean
}
export interface CatalogResponse {
  git: GitContext | null
  documents: Record<string, CaseDetails>
  defaults: ReaderDefaults
  cases: string[]
  tests?: Record<string, string>
  models: CatalogModel[]
}

/** The hand-checked answer key beside each document in reading_set. */
export interface AnswerEntry {
  section: Section
  title: string
  organization?: string
  issuer?: string
  location?: string
  degree?: string
  field_of_study?: string
  gpa?: number
  start?: string
  end?: string
  date?: string
  expected?: boolean
  link?: string
  bullets?: string[]
  coursework?: string[]
  tools?: string[]
}
export interface AnswerKey {
  entries: AnswerEntry[]
  skills: string[]
}

export interface Preview {
  file: string
  kind: "pdf" | "docx"
  size: number
  text: string
  answer: AnswerKey | null
}

export interface RunConfig {
  temperature: number | null
  max_tokens: number | null
  timeout: number | null
  retries: number
  fallback_model: string | null
  cache: "fresh" | "cached"
  system_prompt: string | null
}
export interface GitContext {
  branch: string
  commit: string
  dirty: boolean
}
export interface CaseDetails {
  file: string
  size: number
  entries: number
  layout: string | null
}
export interface ReaderDefaults {
  temperature: number
  timeout: number
  overall_timeout: number
}
export interface Prompt {
  system: string
  user: string
  schema: Record<string, unknown>
  parameters: Omit<RunConfig, "system_prompt">
  overall_timeout?: number
}
export interface TraceStage {
  id: string
  label: string
  ms: number
  status: "ok" | "warn" | "error" | "skipped"
  note?: string
  input?: string
  output?: string
}
