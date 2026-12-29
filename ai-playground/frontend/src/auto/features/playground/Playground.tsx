import { ArrowDown, ArrowUp, PanelLeftOpen, PanelRightOpen, SquareMousePointer } from "lucide-react"
import { useEffect } from "react"
import { Segmented, Tabs } from "@/auto/components/lab/bits"
import { Button } from "@/components/ui/button"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { Inspector } from "@/auto/features/inspector/Inspector"
import { fmtWhen, plural } from "@/lib/format"
import { getApplicant, getCase, getKey, questionCount } from "@/auto/services/lab"
import { type Filter, isRunning, useLab } from "@/auto/store/lab"
import { CompareTable } from "./CompareTable"
import { FormPane } from "./FormPane"
import { ReviewView } from "./ReviewView"
import { RunBar } from "./RunBar"
import { RunLine } from "./RunLine"
import { type Comparison, matches, useComparison, useShownColumn } from "./useColumns"
import { Writing } from "./Writing"

const FILTERS: Filter[] = ["all", "differences", "critical", "needs_you"]

export function Playground() {
  const { leftOpen, inspectorOpen, set } = useLab()
  const data = useComparison()
  useKeys(data)
  return (
    <div className="flex h-full flex-col">
      <RunBar />
      <div className="flex min-h-0 flex-1">
        {!leftOpen && <SideTab side="left" label="Application" onClick={() => set({ leftOpen: true })} />}
        <ResizablePanelGroup orientation="horizontal" className="min-w-0 flex-1">
          {leftOpen && (
            <>
              <ResizablePanel id="form" defaultSize="23%" minSize="240px" maxSize="45%">
                <FormPane data={data} />
              </ResizablePanel>
              <ResizableHandle />
            </>
          )}
          <ResizablePanel id="results" minSize="380px">
            {data ? <Results data={data} /> : <Ready />}
          </ResizablePanel>
          {data && inspectorOpen && (
            <>
              <ResizableHandle />
              <ResizablePanel id="inspector" defaultSize="25%" minSize="280px" maxSize="50%">
                <Inspector data={data} />
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
        {data && !inspectorOpen && (
          <SideTab side="right" label="Inspector" onClick={() => set({ inspectorOpen: true })} />
        )}
      </div>
    </div>
  )
}

function Results({ data }: { data: Comparison }) {
  const { view, filter, set } = useLab()
  const count = (f: Filter) => data.rows.filter((r) => matches(data, r, f)).length
  return (
    <section aria-label="Results" className="flex h-full min-w-0 flex-col">
      <RunLine data={data} />
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-2.5">
        <Tabs
          label="Result view"
          value={view}
          onChange={(v) => set({ view: v })}
          options={[
            ["compare", "Compare"],
            ["writing", "Written answers"],
            ["review", "Final review"],
          ]}
        />
        {view === "compare" && (
          <div className="ml-auto flex items-center gap-1 py-1">
            <Segmented
              label="Show"
              value={filter}
              onChange={(f) => set({ filter: f })}
              options={[
                ["all", "All"],
                ["differences", "Differences"],
                ["critical", "Critical"],
                ["needs_you", "Needs you"],
              ]
                .filter(([value]) => data.key || value !== "critical")
                .map(([value, label]) => ({
                  value: value as Filter,
                  label: `${label} ${count(value as Filter)}`,
                }))}
            />
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Previous question"
              title="Previous (K)"
              onClick={() => move(data, -1)}
            >
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Next question"
              title="Next (J)"
              onClick={() => move(data, 1)}
            >
              <ArrowDown />
            </Button>
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1">
        {view === "compare" && <CompareTable data={data} />}
        {view === "writing" && <Writing data={data} />}
        {view === "review" && <ReviewView data={data} />}
      </div>
    </section>
  )
}

/** To the next question the filter shows, starting from the open one even if the filter hides it. */
function move(data: Comparison, by: 1 | -1) {
  const { filter, focus, set } = useLab.getState()
  const hits = data.rows.map((r, i) => ({ r, i })).filter((x) => matches(data, x.r, filter))
  if (!hits.length) return
  const at = data.rows.findIndex((r) => r.id === focus?.rowId)
  const next =
    by > 0
      ? (hits.find((x) => x.i > at) ?? hits[0])
      : (hits.findLast((x) => at >= 0 && x.i < at) ?? hits.at(-1)!)
  set({ focus: { rowId: next.r.id, configId: focus?.configId ?? null }, stepId: null })
}

function useKeys(data: Comparison | null) {
  const shown = useShownColumn(data)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useLab.getState()
      const el = e.target as HTMLElement
      if (
        e.defaultPrevented ||
        el.closest("input, textarea, [role=dialog], [role=menu], [role=listbox], [role=slider]")
      )
        return
      if (e.metaKey || e.ctrlKey) {
        if (e.key === "Enter" && !e.repeat && !isRunning(data?.run)) {
          e.preventDefault()
          s.run()
        }
        return
      }
      if (e.altKey) return
      const side = (by: number) => {
        if (!data || !shown) return
        const at = data.columns.findIndex((c) => c.config.id === shown.config.id)
        const next = data.columns[(at + by + data.columns.length) % data.columns.length]
        s.set({ focus: { rowId: s.focus?.rowId ?? data.rows[0].id, configId: next.config.id } })
      }
      const key = e.key.toLowerCase()
      if (e.key === "?") s.set({ helpOpen: true })
      else if (key === "f") s.set({ leftOpen: !s.leftOpen })
      else if (!data) return
      else if (key === "i") s.set({ inspectorOpen: !s.inspectorOpen })
      else if (key === "j" || key === "k") move(data, key === "j" ? 1 : -1)
      else if (key === "h" || key === "l") side(key === "l" ? 1 : -1)
      else if (/^[1-4]$/.test(key) && (data.key || key !== "3"))
        s.set({ filter: FILTERS[+key - 1], view: "compare" })
      else if (isRunning(data.run) && key === "n") s.stepOnce()
      else if (
        isRunning(data.run) &&
        key === " " &&
        !el.closest("button, a, [role=button], [role=tab], label")
      ) {
        e.preventDefault()
        s.pause()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })
}

function SideTab({ side, label, onClick }: { side: "left" | "right"; label: string; onClick: () => void }) {
  const Icon = side === "left" ? PanelLeftOpen : PanelRightOpen
  return (
    <div className={side === "left" ? "border-r bg-muted" : "border-l bg-muted"}>
      <Button
        variant="ghost"
        className="h-auto w-7 flex-col gap-2 rounded-none px-0 py-2.5 text-xs font-normal text-muted-foreground has-[>svg]:px-0"
        onClick={onClick}
        aria-label={`Show ${label.toLowerCase()}`}
      >
        <Icon className="size-4" />
        <span className="[writing-mode:vertical-rl]">{label}</span>
      </Button>
    </div>
  )
}

/** A case is open and nothing has run on it yet. */
function Ready() {
  const { caseId, runs, openRun, set } = useLab()
  const app = getCase(caseId)
  const key = getKey(caseId)
  const person = getApplicant(app.applicantId)
  const earlier = runs.filter((r) => r.caseId === caseId).slice(0, 4)
  const controls = [
    ...new Set(
      app.steps.flatMap((s) =>
        s.fields.map(
          (f) =>
            ({
              text: "text boxes",
              textarea: "written answers",
              select: "lists",
              radios: "radio buttons",
              search: "a search box",
              dropdown: "custom dropdowns",
              file: "a file upload",
            })[f.control],
        ),
      ),
    ),
  ]
  const facts: [string, string][] = [
    ["Applicant", `${person.name}. ${person.summary}`],
    [
      "Form",
      `${plural(app.steps.filter((s) => s.fields.length).length, "step")}, ${plural(questionCount(app), "question")}`,
    ],
    ["Controls", controls.join(", ")],
    [
      "Answer key",
      key
        ? `Yes, with ${plural(Object.values(key).filter((e) => e.action === "ask").length, "question")} the model should not answer`
        : "None. You will see disagreement and failures, not accuracy",
    ],
  ]
  return (
    <div className="flex h-full items-start justify-center overflow-auto p-8">
      <div className="mt-[6vh] w-full max-w-lg">
        <SquareMousePointer className="mb-3 size-5 text-muted-foreground" />
        <h1 className="text-base font-semibold">
          {app.role} at {app.company}
        </h1>
        <p className="mt-1 text-muted-foreground">
          Look over the applicant and the form, then compare models on it.
        </p>
        <dl className="mt-4 grid grid-cols-[110px_1fr] gap-y-1.5 border-t pt-3">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="first-letter:uppercase">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex gap-2">
          <Button
            variant="outline"
            size="xs"
            className="h-7"
            onClick={() => set({ leftOpen: true, leftTab: "form" })}
          >
            Show the form
          </Button>
          <Button
            variant="outline"
            size="xs"
            className="h-7"
            onClick={() => set({ leftOpen: true, leftTab: "job" })}
          >
            Show the job
          </Button>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          WorkIt's rules fill what they can match. Selected models can receive applicant evidence and may
          incur charges.
        </p>
        {earlier.length > 0 && (
          <div className="mt-4 border-t pt-3">
            <h2 className="text-muted-foreground">Earlier runs on this application</h2>
            {earlier.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => openRun(r.id)}
                className="-mx-2 mt-1 flex w-[calc(100%+1rem)] items-center rounded-md px-2 py-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                {r.name}
                <span className="ml-auto text-xs text-muted-foreground">{fmtWhen(r.createdAt)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
