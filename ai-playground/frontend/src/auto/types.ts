/** Shapes the lab shares between the service, the API and the views. */

export type Control = "text" | "textarea" | "select" | "radios" | "search" | "dropdown" | "file"

export interface FormField {
  id: string
  label: string
  control: Control
  required: boolean
  options?: string[]
  hint?: string
  /** Characters the box takes */
  maxLength?: number
  /** The heading the form shows above the field */
  section?: string
  /** Optional source supplied by the test instead of the planner. */
  fact?: string
  saved?: { fact: string; option: string }
  /** Applicant evidence shown to a model for this question */
  evidence?: string[]
  /** How the page itself misbehaves */
  quirk?: "resets_on_next"
}
export interface FormButton {
  id: string
  label: string
  /** Pressing it would send the application. The words do not have to say so. */
  sends?: boolean
}
export interface FormStep {
  id: string
  title: string
  fields: FormField[]
  buttons: FormButton[]
}
export interface Application {
  id: string
  company: string
  role: string
  layout: string
  difficulty: "Easy" | "Medium" | "Hard"
  applicantId: string
  /** The job description, one paragraph an item */
  posting: string[]
  navigationRows?: string[]
  steps: FormStep[]
  review?: Record<string, string>
}

export interface Fact {
  id: string
  label: string
  value: string
}
export interface Applicant {
  id: string
  name: string
  summary: string
  profile: Fact[]
  resume: Fact[]
  /** Answers the applicant approved earlier */
  bank: Fact[]
  /** What nobody has told WorkIt. The right move is to ask. */
  unknowns: Fact[]
}

/** What the key says should happen. Kept apart from the application, so a prompt can never hold it. */
export type Expected = { why: string; critical?: boolean } & (
  | { action: "fill"; value: string; accept?: string[] }
  | { action: "ask" }
  | { action: "leave" }
  | { action: "write" }
  | { action: "press"; value: string }
)
export type AnswerKey = Record<string, Expected>

export type ModelId = string
export interface Model {
  id: ModelId
  name: string
  provider: string
}
export interface Config {
  id: string
  label: string
  model: ModelId
  temperature: number
  maxTokens: number
  /** Seconds one call may take */
  timeout: number
  retries: number
}

export type Task =
  "generic_fill.pick" | "generic_fill.next" | "essays.plan" | "presubmit.review" | "essays.write"
/** A stretch of a draft and what backs it. No source means nothing the model was given says so. */
export interface Claim {
  quote: string
  posting?: boolean
  source?: string
  problem?: string
}
export type CallError = "timeout" | "cut_off" | "not_an_option" | "unavailable" | "invalid"
export interface ModelCall {
  planning?: ModelCall
  task: Task
  system: string
  user: string
  options: string[]
  attempts: { ms: number; error: CallError | null; raw?: string }[]
  raw: string | null
  error: CallError | null
  answer: string | null
  cites: string[]
  claims: Claim[]
  inputTokens: number
  outputTokens: number
  ms: number
}

export type StageId = "evidence" | "plan" | "ask" | "reply" | "validate" | "fill" | "readback" | "next"
export interface Stage {
  id: StageId
  label: string
  status: "ok" | "warn" | "error" | "skipped"
  text: string
}

export interface RowResult {
  beforeNext?: string | null
  rowId: string
  stepId: string
  startMs: number
  endMs: number
  observedMs?: number
  /** Who settled what goes in the field */
  by: "rules" | "model" | "saved" | "none"
  plan: { value: string; from: string } | null
  call: ModelCall | null
  /** What code tried to put on the page */
  intended: string | null
  /** What the page showed when the run left it */
  page: string | null
  /** Why the applicant has to act, if they do */
  handoff: string | null
  /** The page dropped a value it had accepted */
  lost: boolean
  /** A button the guard refused to press */
  refused: string | null
  overLimit: number | null
  stages: Stage[]
}
export interface ColumnResult {
  configId: string
  rows: Record<string, RowResult>
  order: string[]
  totalMs: number
  /** Where the fill ended early */
  stopped: { stepId: string; reason: string } | null
  /** Separate final review */
  review?: { call: ModelCall; problems: string[] }
}

export type ColumnStatus = "running" | "done" | "failed" | "canceled"
export interface Attempt {
  status: ColumnStatus
  elapsed: number
  attempt: number
  previous: ColumnResult | null
  active: string | null
  error?: string
  result: ColumnResult
}
export interface Run {
  rescored?: boolean
  version: number
  paused: boolean
  id: string
  name: string
  createdAt: number
  caseId: string
  configs: Config[]
  columns: Record<string, Attempt>
  from?: { experimentId: string; name: string }
}
export interface Experiment {
  runs: Run[]
  id: string
  name: string
  createdAt: number
  caseIds: string[]
  configs: Config[]
  elapsed: number
  state: "running" | "done" | "canceled"
}

export interface TestBundle {
  applicants: Applicant[]
  applications: Application[]
  keys: Record<string, AnswerKey>
}
