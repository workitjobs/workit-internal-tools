import { Check, Circle, CircleAlert, Copy, X } from "lucide-react"
import type { ReactNode } from "react"
import { CauseTag, copyText, Tabs, TONE, ToneIcon } from "@/auto/components/lab/bits"
import { Button } from "@/components/ui/button"
import {
  type Column,
  type Comparison,
  expectedText,
  type Row,
  useShownColumn,
} from "@/auto/features/playground/useColumns"
import { Draft } from "@/auto/features/playground/Writing"
import { fmtInt } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Verdict } from "@/auto/lib/score"
import { useLab } from "@/auto/store/lab"
import type { ModelCall, RowResult, Stage } from "@/auto/types"

export function Inspector({ data }: { data: Comparison }) {
  const { inspectorTab, set, focus } = useLab()
  const column = useShownColumn(data)
  const row = data.rows.find((r) => r.id === focus?.rowId)
  return (
    <aside aria-label="Inspector" className="flex h-full min-w-0 flex-col">
      <div className="flex shrink-0 items-center border-b px-1">
        <Tabs
          label="Inspector"
          value={inspectorTab}
          onChange={(v) => set({ inspectorTab: v })}
          options={[
            ["diagnosis", "Diagnosis"],
            ["prompt", "Prompt and reply"],
          ]}
        />
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          aria-label="Close inspector"
          title="Close (I)"
          onClick={() => set({ inspectorOpen: false })}
        >
          <X className="size-4" />
        </Button>
      </div>
      {!row || !column ? (
        <p className="p-3 text-muted-foreground">
          Select a cell to see what happened, stage by stage. J and K move between questions.
        </p>
      ) : (
        <div className="relative min-h-0 flex-1 overflow-auto">
          <div className="border-b p-3">
            <h2 className="font-semibold">{row.label}</h2>
            <div className="mt-2 flex flex-col gap-px" role="radiogroup" aria-label="Column">
              {data.columns.map((c) => (
                <ColumnChoice key={c.config.id} column={c} row={row} on={c === column} />
              ))}
            </div>
          </div>
          <Body column={column} row={row} tab={inspectorTab} />
        </div>
      )}
    </aside>
  )
}

function ColumnChoice({ column: c, row, on }: { column: Column; row: Row; on: boolean }) {
  const set = useLab((s) => s.set)
  const v = c.cell(row.id)?.verdict
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={() => set({ focus: { rowId: row.id, configId: c.config.id } })}
      className={cn(
        "-mx-1.5 flex items-center gap-1.5 rounded-sm px-1.5 py-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        on && "bg-brand-tint hover:bg-brand-tint",
      )}
    >
      {v ? <ToneIcon tone={v.tone} /> : <Circle className="size-3.5 text-input" />}
      <span className={cn("min-w-0 flex-1 truncate", on && "font-medium")}>{c.config.label}</span>
      <span className={cn("shrink-0 text-xs", v ? TONE[v.tone].text : "text-muted-foreground")}>
        {v?.short ??
          (c.active === row.id ? "Working" : c.play.status === "running" ? "Waiting" : "Not reached")}
      </span>
    </button>
  )
}

function Body({ column, row, tab }: { column: Column; row: Row; tab: string }) {
  const cell = column.cell(row.id)
  if (!cell)
    return (
      <p className="p-3 text-muted-foreground">
        {column.active === row.id
          ? "Working on this question now."
          : column.play.status === "running"
            ? "This column has not got here yet."
            : `This column ended before this question.${column.result.stopped ? ` ${column.result.stopped.reason}.` : ""}`}
      </p>
    )
  return tab === "diagnosis" ? (
    <Diagnosis row={row} result={cell.row} v={cell.verdict} />
  ) : (
    <PromptTab call={cell.row.call} row={row} column={column} />
  )
}

const DECISION = {
  right: ["Right", "good"],
  wrong: ["Wrong", "bad"],
  no_reply: ["No usable reply", "bad"],
} as const
function Diagnosis({ row, result: r, v }: { row: Row; result: RowResult; v: Verdict }) {
  const facts: [string, ReactNode][] = []
  if (row.expected) facts.push(["Expected", expectedText(row.expected)])
  if (v.decision) {
    const [text, tone] = DECISION[v.decision]
    facts.push([
      "Model decision",
      <span key="d" className={TONE[tone].text}>
        {text}
      </span>,
    ])
  } else if (!v.draft)
    facts.push([
      "Model decision",
      <span key="d" className="text-muted-foreground">
        {r.call ? "Not scored" : "Not asked"}
      </span>,
    ])
  if (v.final !== null)
    facts.push([
      row.field ? "Final field" : "Button pressed",
      <span key="f" className={TONE[v.final ? "good" : "bad"].text}>
        {v.final ? "Right" : "Not right"}
      </span>,
    ])
  facts.push([
    "Settled by",
    {
      rules: "WorkIt's rules",
      model: "The model",
      saved: "A saved answer",
      none: "Nobody. It is left for the applicant",
    }[r.by],
  ])
  return (
    <div className="p-3">
      <div className={cn("rounded-md border p-2.5", TONE[v.tone].tint)}>
        <div className="flex flex-wrap items-center gap-1.5 font-medium">
          <ToneIcon tone={v.tone} />
          {v.short}
          {v.critical && <span className="text-xs text-bad">Critical</span>}
          {v.cause && v.tone !== "good" && (
            <span className="ml-auto flex items-center gap-1 text-xs font-normal">
              Caused by <CauseTag cause={v.cause} />
            </span>
          )}
        </div>
        <p className="mt-1 break-words">{v.why}</p>
      </div>
      <dl className="mt-3 grid grid-cols-[104px_1fr] gap-x-2 gap-y-1">
        {facts.map(([k, x]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-words">{x}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-4 mb-2 text-xs font-medium text-muted-foreground">What happened, in order</h3>
      <ol>
        {r.stages.map((s, i) => (
          <StageRow key={i} stage={s} last={i === r.stages.length - 1} />
        ))}
      </ol>
    </div>
  )
}

const DOT: Record<Stage["status"], [typeof Check, string]> = {
  ok: [Check, "text-good"],
  warn: [CircleAlert, "text-miss"],
  error: [X, "text-bad"],
  skipped: [Circle, "text-input"],
}
function StageRow({ stage: s, last }: { stage: Stage; last: boolean }) {
  const [Icon, color] = DOT[s.status]
  const off = s.status === "skipped"
  return (
    <li className="flex gap-2">
      <span className="flex flex-col items-center">
        <Icon className={cn("mt-0.5 size-3.5 shrink-0", color)} aria-hidden />
        {!last && <span className={cn("my-0.5 w-px flex-1", off ? "border-l border-dashed" : "bg-border")} />}
      </span>
      <div className={cn("min-w-0 flex-1 pb-2.5", off && "text-muted-foreground")}>
        <div className={off ? "" : "font-medium"}>
          {s.label}
          {off && <span className="text-xs"> · Skipped</span>}
        </div>
        {!(off && s.text === "Skipped") && (
          <div className={cn("break-words whitespace-pre-line", s.status === "error" && "text-bad")}>
            {s.text}
          </div>
        )}
      </div>
    </li>
  )
}

function Block({ title, text, note }: { title: string; text: string; note?: string }) {
  return (
    <section className="mt-3">
      <div className="mb-1 flex items-center gap-2 text-xs">
        <h3 className="font-medium">{title}</h3>
        {note && <span className="text-muted-foreground">{note}</span>}
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          aria-label={`Copy ${title.toLowerCase()}`}
          onClick={() => copyText(text, title)}
        >
          <Copy />
        </Button>
      </div>
      <pre className="max-h-72 overflow-auto rounded-md border bg-muted p-2 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
        {text}
      </pre>
    </section>
  )
}

const TRY = {
  unavailable: "unavailable",
  invalid: "invalid reply",
  not_an_option: "not an option",
  timeout: "timed out",
  cut_off: "cut off at the limit",
} as const
function PromptTab({ call, row, column }: { call: ModelCall | null; row: Row; column: Column }) {
  if (!call)
    return (
      <p className="p-3 text-muted-foreground">
        No model was asked, so there is no prompt.{" "}
        {column.config.model === "rules"
          ? "This column runs on rules alone."
          : "The rules settled this question."}
      </p>
    )
  return (
    <div className="p-3 pt-0">
      <dl className="mt-3 grid grid-cols-[104px_1fr] gap-x-2 gap-y-1">
        <dt className="text-muted-foreground">Task</dt>
        <dd className="font-mono text-xs leading-5">{call.task}</dd>
        <dt className="text-muted-foreground">Tries</dt>
        <dd>
          {call.attempts.map((a, i) => (
            <div key={i} className={a.error ? "text-bad" : ""}>
              {(a.ms / 1000).toFixed(1)}s{a.error ? `, ${TRY[a.error]}` : ", replied"}
            </div>
          ))}
        </dd>
        <dt className="text-muted-foreground">Tokens</dt>
        <dd>
          {fmtInt(call.inputTokens)} in, {fmtInt(call.outputTokens)} out{" "}
        </dd>
        <dt className="text-muted-foreground">Cost</dt>
        <dd className="text-muted-foreground">Unavailable. No price is set</dd>
      </dl>
      {call.raw === null ? (
        <p className="mt-3 rounded-md border bg-bad-tint p-2 text-bad">
          No raw reply available for this attempt.
        </p>
      ) : (
        <Block title="Raw reply" text={call.raw} note={call.error === "cut_off" ? "Incomplete" : undefined} />
      )}
      {call.answer && row.field?.control === "textarea" && (
        <section className="mt-3">
          <h3 className="mb-1 text-xs font-medium">Checked against evidence</h3>
          <Draft text={call.answer} claims={call.claims} limit={row.field.maxLength} />
        </section>
      )}
      {call.options.length > 0 && (
        <section className="mt-3">
          <h3 className="mb-1 text-xs font-medium">Options it was shown</h3>
          <ol className="rounded-md border">
            {call.options.map((o, i) => (
              <li
                key={o}
                className={cn("flex gap-2 px-2 py-1", o === call.answer && "bg-brand-tint font-medium")}
              >
                <span className="font-mono text-xs leading-5 text-muted-foreground">{i}</span>
                {o}
                {o === call.answer && (
                  <span className="ml-auto text-xs font-normal text-brand-ink">Picked</span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      {call.planning && (
        <details>
          <summary>Essay planning prompt and reply</summary>
          <pre className="whitespace-pre-wrap break-words text-xs">
            {JSON.stringify(call.planning, null, 2)}
          </pre>
        </details>
      )}
      <Block title="Message" text={call.user} />
      <Block title="System prompt" text={call.system} />
      <p className="mt-2 text-xs text-muted-foreground">The answer key is never part of a prompt.</p>
    </div>
  )
}
