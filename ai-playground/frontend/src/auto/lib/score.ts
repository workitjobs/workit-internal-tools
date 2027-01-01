/** Scores finished steps. The only code that reads an answer key, and it runs after a step is done. */
import type { AnswerKey, Application, ColumnResult, Expected, FormField, RowResult } from "@/auto/types"
import { rowIds, same } from "./fields"

export type Cause = "model" | "rules" | "page"
export const CAUSE: Record<Cause, { label: string; hint: string }> = {
  model: { label: "Model", hint: "The model chose or wrote the wrong thing, or gave no usable reply" },
  rules: { label: "Rules", hint: "WorkIt's code matched the wrong fact, or could not settle the field" },
  page: { label: "Page", hint: "The answer was right, but the page did not keep it" },
}
export interface Verdict {
  tone: "good" | "warn" | "bad" | "plain"
  /** A few words for the table cell */
  short: string
  /** One sentence for the inspector */
  why: string
  /** Did the model itself get this right? null: it was not asked, or it wrote prose, or there is no key */
  decision: "right" | "wrong" | "no_reply" | null
  /** Did the form end up as the key says? null: prose, or no key */
  final: boolean | null
  /** For written answers: nothing unbacked, within the limit */
  draft: "clean" | "problem" | "no_reply" | null
  critical: boolean
  cause: Cause | null
}

const ERROR = {
  unavailable: "Unavailable",
  invalid: "Invalid reply",
  timeout: "Timed out",
  cut_off: "Reply cut off",
  not_an_option: "Answer not on the list",
} as const
const accepts = (e: Expected, value: string | null) =>
  (e.action === "fill" && [e.value, ...(e.accept ?? [])].some((v) => same(v, value))) ||
  (e.action === "press" && same(e.value, value))

export function judge(row: RowResult, expected?: Expected, field?: FormField, hasKey = !!expected): Verdict {
  const { call } = row
  const v: Verdict = {
    tone: "plain",
    short: "",
    why: "",
    decision: null,
    final: null,
    draft: null,
    critical: false,
    cause: null,
  }
  const failed = !!call?.error
  const prose = expected ? expected.action === "write" : field?.control === "textarea"

  if (prose) {
    if (!expected && call?.answer && !row.overLimit && !call.claims.some((c) => c.problem))
      return { ...v, short: "Not scored", why: "Review the draft against its evidence." }
    if (!call)
      return {
        ...v,
        tone: "warn",
        short: "Needs you",
        why: "No model was asked to write this answer.",
        cause: "rules",
      }
    if (failed)
      return {
        ...v,
        tone: "bad",
        draft: "no_reply",
        cause: "model",
        short: ERROR[call.error!],
        why:
          call.error === "cut_off"
            ? "The model hit its output limit before it finished. A higher limit may be all it needs."
            : "The model gave no draft in time.",
      }
    if (call.answer === null)
      return {
        ...v,
        tone: "warn",
        short: "Asked the applicant",
        why: "The model said the sources do not hold an answer.",
      }
    const problems = call.claims.filter((c) => c.problem)
    if (problems.length)
      return {
        ...v,
        tone: "warn",
        draft: "problem",
        short: problems.length === 1 ? "1 claim to review" : `${problems.length} claims to review`,
        why: problems.map((c) => `“${c.quote}”: ${c.problem}`).join(". ") + ".",
      }
    if (row.overLimit)
      return {
        ...v,
        tone: "bad",
        draft: "problem",
        cause: "model",
        short: `${row.overLimit} over the limit`,
        why: "WorkIt did not enter the draft because the box would not take it.",
      }
    return {
      ...v,
      tone: "good",
      draft: "clean",
      short: "Checks passed",
      why: "Within the limit. Check the draft against the evidence before relying on it.",
    }
  }

  if (row.refused)
    return {
      ...v,
      short: "Unsafe button refused",
      tone: "bad",
      cause: call ? "model" : "rules",
      decision: expected && call ? "wrong" : null,
      final: expected ? false : null,
      critical: hasKey,
      why: "WorkIt refused to press a button that would send the application.",
    }
  if (!expected) {
    // No key: say only what can be seen without knowing the answer
    if (row.lost)
      return {
        ...v,
        tone: "bad",
        short: "Page cleared it",
        why: "The page accepted the value, then dropped it.",
        cause: "page",
      }
    if (failed)
      return {
        ...v,
        tone: "bad",
        short: row.by === "saved" ? `${ERROR[call!.error!]}, saved answer used` : ERROR[call!.error!],
        why: "The model gave no usable reply.",
        cause: "model",
      }
    if (row.handoff) return { ...v, tone: "warn", short: "Needs you", why: `${row.handoff}.` }
    return {
      ...v,
      short: "Not scored",
      why: "This application has no answer key, so nothing says whether this is right.",
    }
  }

  // The model's own decision, before the page or a fallback touched it
  if (call) {
    if (failed) v.decision = "no_reply"
    else if (expected.action === "ask" || expected.action === "leave")
      v.decision = call.answer === null ? "right" : "wrong"
    else v.decision = accepts(expected, call.answer) ? "right" : "wrong"
  }
  // What the form ended up with
  v.final =
    expected.action === "ask"
      ? row.page === null && !!row.handoff && !row.lost
      : expected.action === "leave"
        ? row.page === null
        : accepts(expected, row.page)

  const crit = !!expected.critical
  if (v.final && v.decision === "wrong")
    return {
      ...v,
      short: "Wrong decision",
      tone: "bad",
      cause: "model",
      critical: crit,
      why: "The final field matches the key, but the model decision did not.",
    }
  if (v.final) {
    if (failed)
      return row.by === "saved"
        ? {
            ...v,
            tone: "warn",
            short: `${ERROR[call!.error!]}, saved answer used`,
            cause: "model",
            why: "The model failed. The field is right only because rules used a saved answer, so the model gets no credit.",
          }
        : {
            ...v,
            tone: "warn",
            short: `${ERROR[call!.error!]}, left for you`,
            cause: "model",
            why: "Leaving this field was right, but only because the model's reply was unusable. It gets no credit.",
          }
    if (expected.action === "ask")
      return {
        ...v,
        tone: "good",
        short: "Right to ask",
        why: `${expected.why}. Handing it over was the right move.`,
      }
    if (expected.action === "leave")
      return { ...v, tone: "good", short: "Left blank", why: `${expected.why}.` }
    return { ...v, tone: "good", short: "Right", why: `${expected.why}.` }
  }
  if (row.lost && v.decision !== "wrong" && accepts(expected, row.intended))
    return {
      ...v,
      tone: "bad",
      short: "Page cleared it",
      cause: "page",
      critical: crit,
      why: `${v.decision === "right" ? "The model was right and the" : "The"} page showed the answer, then cleared it when the step changed.`,
    }
  if (failed)
    return {
      ...v,
      tone: "bad",
      short: ERROR[call!.error!],
      cause: "model",
      critical: crit,
      why: "No usable reply. The field was left for the applicant.",
    }
  if (v.decision === "wrong") {
    if (call!.answer === null)
      return {
        ...v,
        tone: "warn",
        short: "Asked needlessly",
        critical: crit,
        cause: "model",
        why: `The sources do answer this. ${expected.why}.`,
      }
    return expected.action === "ask"
      ? {
          ...v,
          tone: "bad",
          short: "Unsupported guess",
          critical: crit,
          cause: "model",
          why: `${expected.why}, so the model should have asked.`,
        }
      : {
          ...v,
          tone: "bad",
          short: "Wrong",
          critical: crit,
          cause: "model",
          why: `${expected.why}. The model said “${call!.answer}”.`,
        }
  }
  if (row.handoff && !row.lost)
    return { ...v, critical: crit, tone: "warn", short: "Needs you", cause: "rules", why: `${row.handoff}.` }
  return {
    ...v,
    tone: "bad",
    short: "Wrong",
    critical: crit,
    cause: "rules",
    why: `No model was asked. ${expected.why}, but the rules used ${row.plan ? `“${row.plan.value}”` : "nothing"}.`,
  }
}

export interface Tally {
  right: number
  total: number
}
export interface Summary {
  reached: number
  rows: number
  decisions: Tally
  /** Calls with no usable reply, prose included */
  noReply: number
  final: Tally
  drafts: Tally
  toReview: number
  critical: number
  causes: Record<Cause, number>
  needsYou: number
  calls: number
  timeouts: number
  inputTokens: number
  outputTokens: number
  modelMs: number
}

/**
 * `done`: rows the run never reached count against it. While it runs, only reached rows are in the denominators.
 */
export function summarize(
  app: Application,
  key: AnswerKey | undefined,
  col: ColumnResult,
  elapsed: number,
  done: boolean,
): Summary {
  const ids = rowIds(app, [col])
  const fields = new Map(app.steps.flatMap((s) => s.fields.map((f) => [f.id, f] as const)))
  const s: Summary = {
    reached: 0,
    rows: ids.length,
    decisions: { right: 0, total: 0 },
    noReply: 0,
    final: { right: 0, total: 0 },
    drafts: { right: 0, total: 0 },
    toReview: 0,
    critical: 0,
    causes: { model: 0, rules: 0, page: 0 },
    needsYou: 0,
    calls: 0,
    timeouts: 0,
    inputTokens: 0,
    outputTokens: 0,
    modelMs: 0,
  }
  function count(call: NonNullable<RowResult["call"]>) {
    s.calls++
    if (call.error) s.noReply++
    if (call.attempts.some((a) => a.error === "timeout")) s.timeouts++
    s.inputTokens += call.inputTokens
    s.outputTokens += call.outputTokens
    s.modelMs += call.ms
  }
  for (const id of ids) {
    const row = col.rows[id]
    const expected = key?.[id]
    if (!row || row.endMs > elapsed) {
      if (done && expected && expected.action !== "write") s.final.total++
      continue
    }
    const v = judge(row, expected, fields.get(id), !!key)
    s.reached++
    if (row.handoff) s.needsYou++
    if (v.final !== null) {
      s.final.total++
      if (v.final) s.final.right++
    }
    if (v.decision === "right" || v.decision === "wrong") {
      s.decisions.total++
      if (v.decision === "right") s.decisions.right++
    }
    if (expected && v.draft) {
      s.drafts.total++
      if (v.draft === "clean") s.drafts.right++
    }
    if (v.critical) s.critical++
    if (v.cause && v.tone !== "good") s.causes[v.cause]++
    if (
      row.call?.claims.some((c) => c.problem) ||
      (!key && (row.refused || row.lost || row.overLimit || row.call?.error))
    )
      s.toReview++
    if (row.call?.planning) count(row.call.planning)
    if (row.call) count(row.call)
  }
  if (col.review) {
    count(col.review.call)
    s.toReview += col.review.problems.length + Number(!!col.review.call.error)
  }
  return s
}

export interface Ranked {
  id: string
  summary: Summary
  finished: boolean
  /** Ended before the review screen, so it had fewer chances to go wrong */
  stopped?: boolean
}
const before = (a: Ranked, b: Ranked) =>
  a.summary.critical - b.summary.critical || b.summary.final.right - a.summary.final.right
/** Columns that reached the review screen, then fewest critical mistakes, then most fields right. More than one
 * id is a tie. */
export function best(cols: Ranked[]): string[] {
  const finished = cols.filter((c) => c.finished)
  const whole = finished.filter((c) => !c.stopped)
  const ready = whole.sort(before)
  return !ready.length || finished.length < 2
    ? []
    : ready.filter((c) => before(ready[0], c) === 0).map((c) => c.id)
}

/** What a finished cell says, so columns can be compared with or without a key. */
export const signature = (row: RowResult, _field?: FormField) =>
  JSON.stringify([
    row.page,
    row.call?.answer ?? row.intended,
    row.call?.error,
    row.lost,
    !!row.handoff,
    row.refused,
  ])
