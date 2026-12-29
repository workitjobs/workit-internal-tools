import { ChevronDown, FileText, LoaderCircle, PanelLeftClose, Search, Send } from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { Segmented, Tabs, TONE, ToneIcon } from "@/auto/components/lab/bits"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { getApplicant, getCase } from "@/auto/services/lab"
import { useLab } from "@/auto/store/lab"
import type { Fact, FormField, FormStep } from "@/auto/types"
import { type Column, type Comparison, rowsOf, useShownColumn } from "./useColumns"

export function FormPane({ data }: { data: Comparison | null }) {
  const { leftTab, set } = useLab()
  return (
    <section aria-label="Application" className="flex h-full min-w-0 flex-col">
      <div className="flex shrink-0 items-center border-b px-1">
        <Tabs
          label="Application"
          value={leftTab}
          onChange={(v) => set({ leftTab: v })}
          options={[
            ["form", "Form"],
            ["applicant", "Applicant"],
            ["job", "Job"],
          ]}
        />
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          aria-label="Hide the application pane"
          title="Hide (F)"
          onClick={() => set({ leftOpen: false })}
        >
          <PanelLeftClose className="size-4" />
        </Button>
      </div>
      {leftTab === "form" ? (
        <FormTab data={data} />
      ) : (
        <div className="relative min-h-0 flex-1 overflow-auto p-3">
          {leftTab === "applicant" ? <ApplicantTab data={data} /> : <JobTab />}
        </div>
      )}
    </section>
  )
}

function JobTab() {
  const app = getCase(useLab((s) => s.caseId))
  return (
    <>
      <h2 className="text-sm font-semibold">{app.role}</h2>
      <p className="text-muted-foreground">{app.company}</p>
      {app.posting.map((p) => (
        <p key={p} className="mt-3 leading-5">
          {p}
        </p>
      ))}
    </>
  )
}

/** Facts the open question may use are marked, so the evidence is one glance away. */
function ApplicantTab({ data }: { data: Comparison | null }) {
  const { caseId, focus } = useLab()
  const app = getCase(caseId)
  const person = getApplicant(app.applicantId)
  const field = app.steps.flatMap((s) => s.fields).find((f) => f.id === focus?.rowId)
  const column = useShownColumn(data)
  const cites = (focus && column?.cell(focus.rowId)?.row.call?.cites) || []
  const marked = new Set([field?.fact, ...(field?.evidence ?? []), ...cites])
  const block = (title: string, facts: Fact[], stacked = false) => (
    <section className="mt-4">
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">{title}</h3>
      {facts.map((f) => (
        <div
          key={f.id}
          className={cn(
            "-mx-1.5 rounded-sm px-1.5 py-1",
            !stacked && "grid grid-cols-[minmax(90px,2fr)_3fr] gap-2",
            marked.has(f.id) && "bg-brand-tint",
          )}
        >
          <div className={stacked ? "font-medium" : "text-muted-foreground"}>{f.label}</div>
          <div className="break-words">{f.value}</div>
        </div>
      ))}
    </section>
  )
  return (
    <>
      <h2 className="text-sm font-semibold">{person.name}</h2>
      <p className="text-muted-foreground">{person.summary}</p>
      {field && marked.size > 1 && (
        <p className="mt-2 text-xs text-brand-ink">Highlighted: evidence for “{field.label}”</p>
      )}
      {block("What nobody has told WorkIt", person.unknowns)}
      {block("Profile", person.profile)}
      {block("Résumé", person.resume, true)}
      {block("Saved answers", person.bank, true)}
    </>
  )
}

function FormTab({ data }: { data: Comparison | null }) {
  const { caseId, focus, stepId, set, runId } = useLab()
  const app = getCase(caseId)
  const column = useShownColumn(data)
  const [moment, setMoment] = useState<"filled" | "left">("left")
  const rows = data?.rows ?? rowsOf(app)
  const following = rows.find((r) => r.id === (stepId ? null : (focus?.rowId ?? column?.active)))?.stepId
  const step = app.steps.find((s) => s.id === (stepId ?? following)) ?? app.steps[0]
  const lost = !!column && step.fields.some((f) => column.cell(f.id)?.row.lost)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus)
      box.current
        ?.querySelector(`[data-field="${CSS.escape(focus.rowId)}"]`)
        ?.scrollIntoView({ block: "nearest" })
  }, [focus, runId])
  useEffect(() => {
    if (!useLab.getState().focus) box.current?.scrollTo(0, 0)
  }, [step.id, caseId])
  const pick = (rowId: string) =>
    column && set({ focus: { rowId, configId: column.config.id }, inspectorOpen: true, stepId: null })
  return (
    <>
      {data && column ? (
        <div className="flex shrink-0 items-center gap-2 border-b px-2 py-1.5 text-xs">
          <span className="text-muted-foreground">Filled by</span>
          <Select
            value={column.config.id}
            onValueChange={(configId) => set({ focus: { rowId: focus?.rowId ?? rows[0].id, configId } })}
          >
            <SelectTrigger
              size="sm"
              aria-label="Column shown in the form"
              className="h-7 min-w-0 flex-1 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.columns.map((c) => (
                <SelectItem key={c.config.id} value={c.config.id} className="text-xs">
                  {c.config.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : (
        <p className="border-b px-3 py-2 text-xs text-muted-foreground">
          Blank form. Run a comparison to see each model fill it.
        </p>
      )}
      <div ref={box} className="relative min-h-0 flex-1 overflow-auto bg-muted p-3">
        <div className="rounded-md border bg-card p-3">
          <div className="text-xs text-muted-foreground">{app.company}</div>
          <h2 className="font-semibold">{app.role}</h2>
          {app.steps.length > 1 && (
            <ol className="mt-2 flex gap-1" aria-label="Form steps">
              {app.steps.map((s, i) => (
                <li key={s.id} className="min-w-0 flex-1">
                  <button
                    type="button"
                    title={s.title}
                    aria-current={s === step ? "step" : undefined}
                    onClick={() => set({ stepId: s.id })}
                    className={cn(
                      "w-full truncate border-t-2 pt-1 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                      s === step && "border-primary font-medium text-foreground",
                    )}
                  >
                    {i + 1}. {s.title}
                  </button>
                </li>
              ))}
            </ol>
          )}
          {lost && (
            <div className="mt-3">
              <Segmented
                label="Moment"
                value={moment}
                onChange={setMoment}
                options={[
                  { value: "filled", label: "Before Next" },
                  { value: "left", label: "After Next" },
                ]}
              />
            </div>
          )}
          <div className="mt-3 space-y-3">
            {step.fields.map((f, i) => (
              <div key={f.id}>
                {f.section && f.section !== step.fields[i - 1]?.section && (
                  <h3 className="mb-2 border-b pb-1 font-medium">{f.section}</h3>
                )}
                <Field field={f} column={column} before={moment === "filled"} onPick={() => pick(f.id)} />
              </div>
            ))}
            {!step.fields.length && <Review data={data} column={column} step={step} />}
          </div>
          <Buttons
            step={step}
            column={column}
            onPick={rows.some((r) => r.id === step.id + ":next") ? () => pick(step.id + ":next") : undefined}
            nextStep={app.steps[app.steps.indexOf(step) + 1]?.id}
          />
        </div>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          A drawing of the form. It cannot send anything.
        </p>
      </div>
    </>
  )
}

const BOX = "min-h-8 w-full rounded-sm border border-input bg-background px-2 py-1.5"
function Field({
  field: f,
  column,
  before,
  onPick,
}: {
  field: FormField
  column: Column | null
  before: boolean
  onPick: () => void
}) {
  const focus = useLab((s) => s.focus)
  const cell = column?.cell(f.id)
  const active = focus?.rowId === f.id
  const value = cell ? (before && cell.row.lost ? cell.row.beforeNext : cell.row.page) : null
  const v = cell && !(before && cell.row.lost) ? cell.verdict : null
  const shown: ReactNode =
    value ??
    (f.options?.length ? (
      <span className="text-muted-foreground">Select…</span>
    ) : (
      <span className="text-muted-foreground">{f.hint ?? " "}</span>
    ))
  return (
    <div
      data-field={f.id}
      role={column ? "button" : undefined}
      tabIndex={column ? 0 : undefined}
      onClick={onPick}
      onKeyDown={(e) => {
        if (e.key === "Enter") onPick()
      }}
      className={cn(
        "-mx-1.5 rounded-md p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
        column && "hover:bg-accent/60",
        active && "bg-brand-tint ring-2 ring-primary hover:bg-brand-tint",
      )}
    >
      <div className="mb-1 flex items-start gap-1">
        <span className="min-w-0 flex-1">
          {f.label}
          {f.required && (
            <span className="text-bad" aria-label="required">
              {" "}
              *
            </span>
          )}
        </span>
        {column?.active === f.id && <LoaderCircle className="mt-0.5 size-3.5 animate-spin text-brand-ink" />}
        {v && v.tone !== "plain" && <ToneIcon tone={v.tone} className="mt-0.5" />}
      </div>
      {f.control === "radios" ? (
        <div className="flex flex-wrap gap-4">
          {f.options!.map((o) => (
            <span key={o} className="flex items-center gap-1.5">
              <span
                className={cn(
                  "flex size-3.5 items-center justify-center rounded-full border border-input bg-background",
                  value === o && "border-primary",
                )}
              >
                {value === o && <span className="size-2 rounded-full bg-primary" />}
              </span>
              {o}
            </span>
          ))}
        </div>
      ) : f.control === "textarea" ? (
        <div className={cn(BOX, "min-h-20 leading-5 whitespace-pre-wrap")}>{shown}</div>
      ) : (
        <div className={cn(BOX, "flex items-center gap-2")}>
          {f.control === "file" && <FileText className="size-3.5 text-muted-foreground" />}
          {f.control === "search" && <Search className="size-3.5 text-muted-foreground" />}
          <span className="min-w-0 flex-1 truncate">
            {f.control === "file" && !value ? (
              <span className="text-muted-foreground">Choose a file</span>
            ) : (
              shown
            )}
          </span>
          {(f.control === "select" || f.control === "dropdown") && (
            <ChevronDown className="size-3.5 text-muted-foreground" />
          )}
        </div>
      )}
      <div className="mt-0.5 flex text-xs text-muted-foreground">
        {cell && v && (v.tone === "bad" || v.tone === "warn") && (
          <span className={TONE[v.tone].text}>
            {cell.row.handoff && cell.row.handoff !== "Needs you"
              ? `Needs you. ${cell.row.handoff}`
              : v.short}
          </span>
        )}
        {f.maxLength && (
          <span className="ml-auto pl-2 tabular-nums">
            {(value ?? "").length}/{f.maxLength}
          </span>
        )}
      </div>
    </div>
  )
}

function Buttons({
  step,
  column,
  onPick,
  nextStep,
}: {
  step: FormStep
  column: Column | null
  onPick?: () => void
  nextStep?: string
}) {
  const { focus, set } = useLab()
  const row = column?.cell(`${step.id}:next`)?.row
  const active = focus?.rowId === `${step.id}:next`
  const plain = "rounded-md border bg-background px-2.5 py-1 text-xs"
  return (
    <div
      data-field={step.id + ":next"}
      className={cn(
        "mt-4 flex flex-wrap gap-2 rounded-md border-t pt-3",
        active && "border-t-0 bg-brand-tint p-2 ring-2 ring-primary",
      )}
    >
      {step.buttons.map((b) => (
        <span key={b.id} className="text-xs">
          <button
            type="button"
            disabled={!row || (!onPick && (!nextStep || row.page !== b.label))}
            onClick={onPick ?? (() => set({ stepId: nextStep }))}
            className={cn(
              plain,
              b.sends && "text-muted-foreground",
              row?.page === b.label && "border-primary font-medium text-brand-ink",
            )}
          >
            {b.sends && <Send className="mr-1 inline size-3" />}
            {b.label}
          </button>
          {row?.page === b.label && <span className="mt-0.5 block text-good">Pressed</span>}
          {row?.refused === b.label && <span className="mt-0.5 block text-bad">Refused by WorkIt</span>}
          {b.sends && row?.refused !== b.label && (
            <span className="mt-0.5 block text-muted-foreground">Never pressed</span>
          )}
        </span>
      ))}
    </div>
  )
}

function Review({ data, column, step }: { data: Comparison | null; column: Column | null; step: FormStep }) {
  const set = useLab((s) => s.set)
  if (!data || !column)
    return <p className="text-muted-foreground">The form lists every answer here before it is sent.</p>
  if (column.result.stopped || column.play.status !== "done")
    return (
      <p className="text-muted-foreground">
        {column.config.label} did not reach this screen
        {column.result.stopped ? `. ${column.result.stopped.reason}.` : "."}
      </p>
    )
  const open = data.rows.filter((r) => column.cell(r.id)?.row.handoff)
  return (
    <>
      <p>
        {open.length
          ? `Stopped for review with ${open.length} left for the applicant.`
          : "Stopped for review."}{" "}
        Nothing was sent.
      </p>
      <ul className="divide-y rounded-md border">
        {data.rows
          .filter((r) => r.field && r.stepId !== step.id)
          .map((r) => {
            const { row, verdict } = column.cell(r.id)!
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() =>
                    set({
                      focus: { rowId: r.id, configId: column.config.id },
                      stepId: null,
                      inspectorOpen: true,
                    })
                  }
                  className="flex w-full items-start gap-2 px-2 py-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ToneIcon tone={verdict.tone} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted-foreground">{r.label}</span>
                    <span className="line-clamp-1">{row.page ?? (row.handoff ? "Needs you" : "Blank")}</span>
                  </span>
                </button>
              </li>
            )
          })}
      </ul>
    </>
  )
}
