/** Reads the API's run into what a developer needs to know: did the model answer, and if not, why. */
import type { ModelResult, RunStatus } from "@/types/lab"
import type { RunWire } from "@/types/wire"

/**
 * `fallback` alone says "the parser's reading was saved". A model that ran past its own wait
 * arrives as reason "model_unavailable" with an attempt marked "interrupted" (WorkIt's LLM seam
 * turns the timeout into ScoutUnavailable), so the attempts decide what counts as timed out.
 */
export function outcomeOf(run: RunWire): RunStatus {
  if (!run.fallback) return "completed"
  const last = run.attempts.at(-1)
  if (run.reason === "timeout" || last?.error === "interrupted") return "timed_out"
  if (run.reason === "nothing_backed") return "parser_fallback"
  return "failed"
}

export const STATUS_TEXT: Record<RunStatus, string> = {
  waiting: "Waiting",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  timed_out: "Timed out",
  parser_fallback: "Parser fallback",
  canceled: "Canceled",
}

export function failureText(result: ModelResult): { title: string; detail: string } {
  const { run } = result
  const error = run.attempts.at(-1)?.error
  switch (outcomeOf(run)) {
    case "timed_out":
      return {
        title: "Model timed out",
        detail:
          "The wait ran out before the model finished its reply. Retry this model to request another reading.",
      }
    case "parser_fallback":
      return {
        title: "No verified entries",
        detail:
          "The model answered, but every entry failed the check against the resume text. See its raw reply in Model response.",
      }
    default:
      return run.reason === "wrong_shape"
        ? {
            title: "Invalid reply format",
            detail: "The JSON was cut off or malformed, so WorkIt rejected the whole reply.",
          }
        : {
            title: `Provider unavailable${error ? ` (${error})` : ""}`,
            detail: "The provider refused or dropped the request. Check the trace for details.",
          }
  }
}

/** Seconds the developer waited on this model, and whether the limit cut it off. */
export function durationOf(result: ModelResult): { seconds: number; cut: boolean } {
  const cut = outcomeOf(result.run) === "timed_out"
  // WorkIt's seconds.AI can be zero for interruptions and omits unsuccessful
  // attempts before a successful response. Prefer the measured lab stage.
  const stage = result.run.trace?.find((step) => step.id === "model")
  return { seconds: stage ? stage.ms / 1000 : result.run.seconds.AI, cut }
}

export function tokensOf(run: RunWire): { input: number; output: number } | null {
  const answered = run.attempts.filter((a) => a.input_tokens !== undefined)
  if (!answered.length) return null
  return {
    input: answered.reduce((n, a) => n + a.input_tokens!, 0),
    output: answered.reduce((n, a) => n + (a.output_tokens ?? 0), 0),
  }
}

/** Another model that answered in this one's place, when a fallback model is set. */
export function answeredBy(run: RunWire): string | null {
  const last = run.attempts.at(-1)
  const name = run.answered_by ?? last?.model
  return name && !run.fallback && name !== run.model ? name : null
}

export function sourceLabel(run?: RunWire) {
  if (!run) return undefined
  if (run.fallback) return "Parser fallback"
  return (
    [run.cached ? "Cached reply" : "", answeredBy(run) ? "Via " + answeredBy(run) : ""]
      .filter(Boolean)
      .join(" · ") || undefined
  )
}
