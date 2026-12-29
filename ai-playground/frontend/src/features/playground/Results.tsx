import { sourceQuery } from "@/lib/source"
import { ArrowDown, ArrowUp, ScanText } from "lucide-react"
import { useEffect, useMemo } from "react"
import { Segmented } from "@/components/lab/bits"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { SECTION_LABELS } from "@/lib/compare"
import { fmtSize, fmtWhen, plural } from "@/lib/format"
import { cn } from "@/lib/utils"
import { useCurrent, useLab } from "@/store/lab"
import type { ReadingMode, ResultView } from "@/types/lab"
import { type Comparison, useComparison } from "./columns"
import { worthARow } from "./CompareTable"
import { FieldsView } from "./FieldsView"
import { JsonView } from "./JsonView"
import { MetricsView } from "./MetricsView"
import { ResponseView } from "./ResponseView"
import { StructuredView } from "./StructuredView"

const VIEWS: { value: ResultView; label: string }[] = [
  { value: "structured", label: "Structured" },
  { value: "fields", label: "Fields" },
  { value: "json", label: "JSON" },
  { value: "response", label: "Model response" },
  { value: "metrics", label: "Metrics" },
]
const MODES: { value: ReadingMode; label: string; hint: string }[] = [
  { value: "ai", label: "AI reading", hint: "What the model read, after WorkIt's check against the text" },
  { value: "combined", label: "Combined", hint: "AI and parser merged: what WorkIt saves" },
  { value: "rules", label: "Rule-based", hint: "The Python parser alone, the same for every model" },
]

export function Results() {
  const current = useCurrent()
  if (!current) return <Ready />
  if (current.parserError)
    return (
      <p role="alert" className="p-5 text-bad">
        {current.parserError}
      </p>
    )
  return <Compared />
}

function Compared() {
  const { view, mode, set, diffOnly, section, showParser, selected } = useLab()
  const data = useComparison()
  const table = view === "fields" || view === "structured"
  const sections = [...new Set(data.groups.map((g) => g.section))]
  const active = section !== "all" && !sections.some((s) => s === section) ? "all" : section
  const groups = active === "all" ? data.groups : data.groups.filter((g) => g.section === active)
  return (
    <section aria-label="Results" className="flex h-full min-w-0 flex-col">
      <RunLine data={data} />
      <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 border-b px-2.5">
        <div role="tablist" aria-label="Result view" className="flex">
          {VIEWS.filter((v) => selected.length || v.value !== "response").map((v) => (
            <button
              key={v.value}
              type="button"
              role="tab"
              aria-selected={view === v.value}
              onClick={() => set({ view: v.value })}
              className={cn(
                "h-9 border-b-2 border-transparent px-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                view === v.value && "border-primary font-medium text-foreground",
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
        {!!selected.length && (table || view === "json") && (
          <Segmented
            label="Reading"
            value={mode}
            onChange={(m) => set({ mode: m, focus: null })}
            options={MODES}
          />
        )}
        {table && (
          <div className="ml-auto flex items-center gap-2.5 py-1">
            {!!selected.length && mode !== "rules" && (
              <Toggle label="Show parser" on={showParser} onChange={(v) => set({ showParser: v })} />
            )}
            <Select value={active} onValueChange={(v) => set({ section: v, focus: null })}>
              <SelectTrigger size="sm" aria-label="Section" className="h-7 text-xs shadow-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">
                  All sections
                </SelectItem>
                {sections.map((s) => (
                  <SelectItem key={s} value={s} className="text-xs">
                    {SECTION_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Toggle label="Differences only" on={diffOnly} onChange={(v) => set({ diffOnly: v })} />
            {view === "fields" && <Stepper data={data} active={active} />}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1">
        {view === "fields" && <FieldsView data={data} groups={groups} />}
        {view === "structured" && <StructuredView data={data} groups={groups} />}
        {view === "json" && <JsonView data={data} />}
        {view === "response" && <ResponseView data={data} />}
        {view === "metrics" && <MetricsView data={data} />}
      </div>
    </section>
  )
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-xs whitespace-nowrap">
      <Switch size="sm" checked={on} onCheckedChange={onChange} />
      {label}
    </label>
  )
}

/** Walks the rows that differ, from the toolbar or with J and K. */
function Stepper({ data, active }: { data: Comparison; active: string }) {
  const focus = useLab((s) => s.focus)
  const set = useLab((s) => s.set)
  const rows = useMemo(
    () =>
      data.groups
        .filter((g) => active === "all" || g.section === active)
        .flatMap((g) =>
          g.rows.filter((r) => r.different && worthARow(r)).map((r) => ({ groupId: g.id, row: r })),
        ),
    [data.groups, active],
  )
  const at = rows.findIndex((r) => r.row.id === focus?.rowId)
  const step = (by: number) => {
    if (!rows.length) return
    const next = rows[at < 0 ? (by > 0 ? 0 : rows.length - 1) : (at + by + rows.length) % rows.length]
    set({
      focus: {
        rowId: next.row.id,
        groupId: next.groupId,
        modelId: null,
        find: sourceQuery(next.row),
      },
    })
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement).closest("input, textarea, [role=dialog], [role=menu], [role=listbox]")
      )
        return
      if (e.key === "j") step(1)
      if (e.key === "k") step(-1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })
  return (
    <span
      className="flex items-center text-xs whitespace-nowrap text-muted-foreground tabular-nums"
      title={plural(rows.length, "difference")}
    >
      {at < 0 ? rows.length : `${at + 1}/${rows.length}`}
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Previous difference"
        title="Previous difference (K)"
        disabled={!rows.length}
        onClick={() => step(-1)}
      >
        <ArrowUp />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Next difference"
        title="Next difference (J)"
        disabled={!rows.length}
        onClick={() => step(1)}
      >
        <ArrowDown />
      </Button>
    </span>
  )
}

function RunLine({ data }: { data: Comparison }) {
  const { experiments, setBaseline, rename, source } = useLab()
  const e = data.experiment!
  const others = experiments.filter((x) => x.id !== e.id && x.source.id === e.source.id)
  return (
    <div className="flex min-h-8 shrink-0 flex-wrap items-center gap-2 border-b px-2.5 text-xs whitespace-nowrap text-muted-foreground">
      <input
        key={e.id}
        aria-label="Experiment name"
        defaultValue={e.name}
        onBlur={(x) => rename(e.id, x.target.value.trim() || e.name)}
        onKeyDown={(x) => x.key === "Enter" && x.currentTarget.blur()}
        className="field-sizing-content max-w-64 min-w-16 truncate rounded-sm px-1 py-0.5 text-foreground outline-none hover:bg-accent focus:bg-accent focus:ring-1 focus:ring-ring"
      />
      <span>{fmtWhen(e.createdAt)}</span>
      {e.git && (
        <span className="font-mono" title={e.git.branch}>
          {e.git.commit}
          {e.git.dirty && "*"}
        </span>
      )}
      {!source ? (
        <span className="text-miss">History only · document unavailable</span>
      ) : (
        !e.answer && <span className="text-foreground">No answer key</span>
      )}
      <span className="ml-auto flex items-center gap-1.5">
        Compare with
        <Select
          value={e.baselineId && others.some((o) => o.id === e.baselineId) ? e.baselineId : "none"}
          onValueChange={(v) => setBaseline(v === "none" ? null : v)}
        >
          <SelectTrigger
            size="sm"
            aria-label="Earlier run to compare with"
            className="h-6! max-w-56 px-2 text-xs shadow-none"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none" className="text-xs">
              No earlier run
            </SelectItem>
            {others.map((o) => (
              <SelectItem key={o.id} value={o.id} className="text-xs">
                {o.name}, {fmtWhen(o.createdAt)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </span>
    </div>
  )
}

/** A resume is open and nothing has run on it yet. */
function Ready() {
  const { source, selected, openExperiment } = useLab()
  const experiments = useLab((s) => s.experiments)
  if (!source) return null
  const { file, id, answer } = source.doc
  const earlier = experiments.filter((e) => e.source.id === id).slice(0, 4)
  const facts: [string, string][] = answer
    ? [
        [
          "Answer key",
          plural(answer.entries.length, "entry", "entries") + ", " + plural(answer.skills.length, "skill"),
        ],
        ["Accuracy", "Scored automatically by WorkIt"],
      ]
    : [
        ["Type", source.doc.kind.toUpperCase()],
        ["Size", fmtSize(source.doc.size)],
        ["Preview text", source.doc.text.length.toLocaleString("en-US") + " characters"],
        ["Comparison", "No answer key. Differences indicate disagreement only."],
      ]
  return (
    <div className="flex h-full items-start justify-center overflow-auto p-8">
      <div className="mt-[8vh] w-full max-w-md">
        <ScanText className="mb-3 size-5 text-muted-foreground" />
        <h1 className="font-mono text-base font-medium">{file}</h1>
        <p className="mt-1 text-muted-foreground">
          {selected.length
            ? `Ready to run with ${plural(selected.length, "model")}.`
            : "Add models in the bar above to compare them, or run the parser alone."}
        </p>
        <dl className="mt-4 grid grid-cols-[110px_1fr] gap-y-1.5 border-t pt-3">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="first-letter:uppercase">{v}</dd>
            </div>
          ))}
        </dl>
        {selected.length > 0 && (
          <p className="mt-4 text-xs text-muted-foreground">
            Running sends resume text to selected providers. Cancel stops waiting, but the provider may
            continue.
          </p>
        )}
        {earlier.length > 0 && (
          <div className="mt-4 border-t pt-3">
            <h2 className="text-muted-foreground">Earlier runs on this resume</h2>
            {earlier.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => openExperiment(e.id)}
                className="-mx-2 mt-1 flex w-[calc(100%+1rem)] items-center rounded-md px-2 py-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                {e.name}
                <span className="ml-auto text-xs text-muted-foreground">{fmtWhen(e.createdAt)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
