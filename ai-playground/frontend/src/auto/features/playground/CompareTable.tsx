import { Ban, CircleSlash, LoaderCircle, RotateCcw, Trophy, X } from "lucide-react"
import { Fragment, type ReactNode, useEffect, useRef } from "react"
import { BY, CauseTag, Tip, TONE, ToneIcon } from "@/auto/components/lab/bits"
import { Button } from "@/components/ui/button"
import { fmtInt, plural } from "@/lib/format"
import { cn } from "@/lib/utils"
import { type Cause, CAUSE } from "@/auto/lib/score"
import { useLab } from "@/auto/store/lab"
import { type Column, type Comparison, expectedText, matches, type Row, useShownColumn } from "./useColumns"

const Q = 130
const E = 112
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`
const none = <span className="text-muted-foreground">–</span>
const ratio = (t: { right: number; total: number }) => (t.total ? `${t.right}/${t.total}` : none)

const SCORES: { label: string; hint: string; key?: boolean; show: (c: Column) => ReactNode }[] = [
  {
    label: "Fields right",
    hint: "What the form ended up with, whoever filled it. Rules and saved answers count here. Written answers do not.",
    key: true,
    show: (c) => <b className="font-semibold">{ratio(c.summary.final)}</b>,
  },
  {
    label: "Model decisions right",
    hint: "Only questions the model answered itself. Asking the applicant counts as right when that is what the key expects. Calls with no usable reply are listed apart.",
    key: true,
    show: (c) => (
      <>
        {ratio(c.summary.decisions)}
        {c.summary.noReply > 0 && <span className="text-bad"> +{c.summary.noReply} no reply</span>}
      </>
    ),
  },
  {
    label: "Drafts passing checks",
    key: true,
    hint: "Written answers with no flagged names or numbers and within the limit. Not a quality score.",
    show: (c) => ratio(c.summary.drafts),
  },
  {
    label: "To review",
    hint: "Draft claims, unscored failures and review findings to inspect.",
    show: (c) => c.summary.toReview,
  },
  {
    label: "Critical mistakes",
    key: true,
    hint: "Wrong on a question that could sink the application, or a button that would send it.",
    show: (c) =>
      c.summary.critical ? <span className="font-semibold text-bad">{c.summary.critical}</span> : "0",
  },
  {
    label: "Problems from",
    hint: "Who caused each problem: the model, WorkIt's rules, or the page.",
    show: (c) => {
      const got = (Object.keys(CAUSE) as Cause[]).filter((k) => c.summary.causes[k])
      return got.length ? got.map((k) => `${CAUSE[k].label} ${c.summary.causes[k]}`).join(" · ") : "0"
    },
  },
  {
    label: "Needs you",
    hint: "Questions left for the applicant, rightly or not.",
    show: (c) => c.summary.needsYou,
  },
  {
    label: "Time and tokens",
    hint: "Tokens are input plus output.",
    show: (c) => (
      <>
        {secs(c.play.elapsed)}
        {c.summary.calls > 0 && ` · ${fmtInt(c.summary.inputTokens + c.summary.outputTokens)} tok`}
      </>
    ),
  },
  {
    label: "Cost",
    hint: "No price is set for these models, so no figure is guessed.",
    show: (c) => <span className="text-muted-foreground">{c.summary.calls ? "Unavailable" : "–"}</span>,
  },
]

export function CompareTable({ data }: { data: Comparison }) {
  const { focus, filter, set, scoresOpen, inspectorOpen } = useLab()
  const box = useRef<HTMLDivElement>(null)
  const { app, columns, rows, key } = data
  const shownColumn = useShownColumn(data)
  const left = key ? 2 : 1
  const shown = rows.filter((r) => matches(data, r, filter) || r.id === focus?.rowId)

  // Keep the open question clear of the pinned header and columns
  useEffect(() => {
    if (!focus) return
    const next = requestAnimationFrame(() => {
      const panel = box.current
      const row = panel?.querySelector(`[data-row="${CSS.escape(focus.rowId)}"]`)
      if (!panel || !row) return
      const bounds = panel.getBoundingClientRect()
      const top = bounds.top + panel.querySelector("thead")!.offsetHeight + 28
      const at = row.getBoundingClientRect()
      if (at.top < top) panel.scrollTop -= top - at.top
      else if (at.bottom > bounds.bottom) panel.scrollTop += Math.min(at.bottom - bounds.bottom, at.top - top)
      const cell = row.querySelector("[data-selected]")?.getBoundingClientRect()
      const edge = bounds.left + Q + (key ? E : 0)
      if (cell && cell.left < edge) panel.scrollLeft -= edge - cell.left
      else if (cell && cell.right > bounds.left + panel.clientWidth)
        panel.scrollLeft += cell.right - bounds.left - panel.clientWidth
    })
    return () => cancelAnimationFrame(next)
  }, [focus, filter, scoresOpen, inspectorOpen, key])

  const pick = (rowId: string, configId: string | null) =>
    set({
      focus: { rowId, configId: configId ?? shownColumn?.config.id ?? null },
      inspectorOpen: true,
      stepId: null,
    })

  return (
    <div ref={box} className="relative h-full overflow-auto">
      <table
        className="w-full table-fixed border-separate border-spacing-0 text-left"
        style={{ minWidth: Q + (key ? E : 0) + columns.length * 129 }}
      >
        <colgroup>
          <col style={{ width: Q }} />
          {key && <col style={{ width: E }} />}
          {columns.map((c) => (
            <col key={c.config.id} />
          ))}
        </colgroup>
        <thead className="sticky top-0 z-30">
          <tr className="align-top">
            <th
              scope="col"
              className="sticky left-0 z-10 border-r border-b bg-background p-2 text-xs font-normal text-muted-foreground"
            >
              Question
              <button
                type="button"
                className="mt-1 block rounded-sm text-brand-ink outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => set({ scoresOpen: !scoresOpen })}
              >
                {scoresOpen ? "Hide scores" : "Show scores"}
              </button>
            </th>
            {key && (
              <th
                scope="col"
                className="sticky z-10 border-r border-b bg-muted p-2 text-xs font-normal"
                style={{ left: Q }}
              >
                <div className="text-sm font-semibold">Expected</div>
                <div className="text-muted-foreground">Answer key</div>
              </th>
            )}
            {columns.map((c) => (
              <ColumnHead key={c.config.id} column={c} data={data} brief={!scoresOpen} />
            ))}
          </tr>
          {scoresOpen &&
            SCORES.filter((s) => key || !s.key).map((s, i, list) => (
              <tr key={s.label} className="text-xs">
                <th
                  scope="row"
                  colSpan={left}
                  className={cn(
                    "sticky left-0 z-10 border-r bg-background shadow-[0_1px_0_var(--background),0_-1px_0_var(--background)] px-2 py-px font-normal text-muted-foreground",
                    i === list.length - 1 && "border-b pb-1.5",
                    !i && "pt-1.5",
                  )}
                >
                  <Tip text={s.hint} side="right">
                    <span
                      tabIndex={0}
                      className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {s.label}
                    </span>
                  </Tip>
                </th>
                {columns.map((c) => (
                  <td
                    key={c.config.id}
                    className={cn(
                      "truncate border-r bg-background shadow-[0_1px_0_var(--background),0_-1px_0_var(--background)] px-2 py-px tabular-nums last:border-r-0",
                      i === list.length - 1 && "border-b pb-1.5",
                      !i && "pt-1.5",
                    )}
                  >
                    {c.play.previous && c.play.status !== "running" ? none : s.show(c)}
                  </td>
                ))}
              </tr>
            ))}
        </thead>
        <tbody>
          {app.steps.map((step, n) => {
            const mine = shown.filter((r) => r.stepId === step.id)
            const last = !step.fields.length
            if (!mine.length && !(last && filter === "all")) return null
            return (
              <Fragment key={step.id}>
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={left}
                    className="sticky left-0 z-10 border-r border-b bg-muted px-2 py-1 font-medium"
                  >
                    <span className="text-xs font-normal text-muted-foreground">{n + 1}. </span>
                    {step.title}
                  </th>
                  {columns.map((c) => (
                    <td
                      key={c.config.id}
                      className="border-r border-b bg-muted px-2 py-1 text-xs text-muted-foreground last:border-r-0"
                    >
                      {stepNote(c, step.id, last)}
                    </td>
                  ))}
                </tr>
                {mine.map((r) => (
                  <TableRow
                    key={r.id}
                    row={r}
                    data={data}
                    pick={pick}
                    outside={!matches(data, r, filter)}
                    shownId={shownColumn?.config.id}
                  />
                ))}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {!shown.length && (
        <p className="p-6 text-muted-foreground">
          {
            {
              all: "",
              differences: "The models agree on every finished question.",
              critical: "No critical mistakes so far.",
              needs_you: "Nothing is waiting for the applicant so far.",
            }[filter]
          }
        </p>
      )}
    </div>
  )
}

function stepNote(c: Column, stepId: string, last: boolean) {
  const stop = c.result.stopped
  if (stop?.stepId === stepId && c.play.status === "done")
    return <span className="text-bad">Stopped here · {stop.reason}</span>
  if (last && c.play.status === "done" && !stop) return "Stopped for review, nothing sent"
  return null
}

const STATUS = { running: "", done: "Finished", failed: "Failed", canceled: "Canceled" }
function ColumnHead({ column: c, data, brief }: { column: Column; data: Comparison; brief: boolean }) {
  const { cancel, retry } = useLab()
  const { config, play, summary } = c
  const rules = config.model === "rules"
  const running = play.status === "running"
  const doing = data.rows.find((r) => r.id === c.active)
  const stop = play.status === "done" && c.result.stopped
  return (
    <th scope="col" className="border-r border-b bg-background p-2 text-xs font-normal last:border-r-0">
      <div className="flex items-start gap-1">
        <span className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold" title={config.label}>
          {config.label}
        </span>
        {c.best && <Trophy className="mt-0.5 size-3.5 shrink-0 text-brand-ink" aria-label="Best" />}
        {running ? (
          <Button
            variant="ghost"
            size="icon-xs"
            className="-my-0.5"
            aria-label={`Cancel ${config.label}`}
            title="Cancel this column"
            onClick={() => cancel(config.id)}
          >
            <X />
          </Button>
        ) : (
          !rules &&
          !data.run.from && (
            <Button
              variant="ghost"
              size="icon-xs"
              className="-my-0.5"
              aria-label={`Retry ${config.label}`}
              title="Run this column again"
              onClick={() => retry(config.id)}
            >
              <RotateCcw />
            </Button>
          )
        )}
      </div>
      <div
        className="truncate text-muted-foreground"
        title={
          rules
            ? undefined
            : `Temperature ${config.temperature}, ${plural(config.retries, "retry", "retries")}`
        }
      >
        {rules ? "No model" : `${fmtInt(config.maxTokens)} tok · ${config.timeout}s limit`}
      </div>
      <div
        className="mt-1 h-1 overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-label={`${config.label} progress`}
        aria-valuenow={summary.reached}
        aria-valuemin={0}
        aria-valuemax={summary.rows}
      >
        <div
          className={cn(
            "h-full transition-[width]",
            play.status === "failed" ? "bg-bad" : play.status === "canceled" ? "bg-input" : "bg-primary",
          )}
          style={{ width: `${(100 * summary.reached) / summary.rows}%` }}
        />
      </div>
      <div className="mt-1 flex h-4 items-center gap-1">
        {running ? (
          <LoaderCircle className="size-3 shrink-0 animate-spin text-brand-ink" />
        ) : play.status === "done" ? (
          <ToneIcon tone={stop ? "bad" : "good"} className="size-3" />
        ) : play.status === "failed" ? (
          <Ban className="size-3 shrink-0 text-bad" />
        ) : (
          <CircleSlash className="size-3 shrink-0" />
        )}
        <span className="truncate" title={doing?.label}>
          {running
            ? doing
              ? doing.label
              : "Going to the next step"
            : stop
              ? "Stopped early"
              : play.status === "failed"
                ? (play.error ?? "Failed")
                : STATUS[play.status]}
        </span>
        <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
          {summary.reached}/{summary.rows}
        </span>
      </div>
      {play.attempt > 1 && (
        <div className="text-muted-foreground">
          Try {play.attempt}
          {!running && play.previous && " · Showing the previous result"}
          {running && play.previous && ". Cancel to get the earlier result back"}
        </div>
      )}
      {brief && !play.previous && (
        <div className="mt-0.5 truncate">
          {summary.final.total > 0 && `${summary.final.right}/${summary.final.total} right · `}
          <span className={summary.critical ? "font-medium text-bad" : ""}>
            {summary.final.total ? summary.critical + " critical" : summary.toReview + " to review"}
          </span>
          {` · ${secs(play.elapsed)}`}
        </div>
      )}
    </th>
  )
}

function TableRow({
  row: r,
  data,
  pick,
  outside,
  shownId,
}: {
  row: Row
  data: Comparison
  pick: (rowId: string, configId: string | null) => void
  outside: boolean
  shownId?: string
}) {
  const focus = useLab((s) => s.focus)
  const active = focus?.rowId === r.id
  const button =
    "block h-full w-full px-2 py-1.5 text-left outline-none hover:bg-foreground/4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
  return (
    <tr
      data-row={r.id}
      aria-current={active || undefined}
      className={cn("h-px align-top", active && "[&>*]:border-b-primary")}
    >
      <th
        scope="row"
        className={cn(
          "sticky left-0 z-10 border-r border-b bg-background p-0 font-normal",
          active && "bg-brand-tint",
        )}
      >
        <button type="button" className={button} onClick={() => pick(r.id, null)}>
          <span className={cn(!active && "line-clamp-2")}>{r.label}</span>
          {outside && <span className="block text-xs text-muted-foreground">Outside this filter</span>}
        </button>
      </th>
      {data.key && (
        <td className="sticky z-10 border-r border-b bg-muted p-0" style={{ left: Q }}>
          <button type="button" className={button} onClick={() => pick(r.id, null)}>
            {r.expected && (
              <>
                <span
                  className={cn(
                    "block break-words",
                    r.expected.action !== "fill" && r.expected.action !== "press" && "italic",
                  )}
                >
                  {expectedText(r.expected)}
                </span>
                {r.expected.critical && <span className="block text-xs text-bad">Critical</span>}
              </>
            )}
          </button>
        </td>
      )}
      {data.columns.map((c) => {
        const cell = c.cell(r.id)
        const id = c.config.id
        if (!cell)
          return (
            <td
              key={id}
              className={cn(
                "border-r border-b px-2 py-1.5 text-xs text-muted-foreground last:border-r-0",
                c.play.status !== "running" && "hatch",
              )}
            >
              {c.active === r.id ? (
                <span className="flex items-center gap-1 text-brand-ink">
                  <LoaderCircle className="size-3 animate-spin" />
                  Working
                </span>
              ) : (
                c.play.status !== "running" && "Not reached"
              )}
            </td>
          )
        const { row, verdict: v } = cell
        const by = BY[row.by]
        const chosen = active && shownId === id
        const quiet = v.short === "Right" || v.short === "Not scored" || v.short === "Left blank"
        const said = row.page ?? (row.lost ? row.intended : null) ?? row.refused ?? row.call?.answer
        return (
          <td
            key={id}
            data-selected={chosen || undefined}
            className={cn(
              "border-r border-b p-0 last:border-r-0",
              TONE[v.tone].tint,
              chosen && "shadow-[inset_0_0_0_2px_var(--primary)]",
            )}
          >
            <button type="button" onClick={() => pick(r.id, id)} className={button}>
              <span className="flex items-start gap-1.5">
                <ToneIcon tone={v.tone} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block break-words",
                      (r.field?.control === "textarea" || !active) && "line-clamp-2",
                      row.page === null &&
                        said &&
                        cn(
                          "text-muted-foreground",
                          r.field?.control !== "textarea" && "line-through decoration-1",
                        ),
                    )}
                  >
                    {said ?? (
                      <span className="italic">{row.handoff ? "Left for the applicant" : "Blank"}</span>
                    )}
                  </span>
                  {r.field?.fact && (
                    <span className="block text-xs text-muted-foreground">Source given by test</span>
                  )}
                  {!quiet && (
                    <span
                      className={cn(
                        "mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs",
                        v.tone === "good" ? "text-muted-foreground" : TONE[v.tone].text,
                      )}
                    >
                      {v.cause && v.tone !== "good" && <CauseTag cause={v.cause} />}
                      <span className={v.critical ? "font-semibold" : ""}>{v.short}</span>
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-muted-foreground" title={`Settled by: ${by.label}`}>
                  <by.icon className="mt-0.5 size-3" aria-hidden />
                  <span className="sr-only">{`${quiet ? v.short : ""} Settled by ${by.label}`}</span>
                </span>
              </span>
            </button>
          </td>
        )
      })}
    </tr>
  )
}
