import { Check, ChevronDown, ChevronRight, Minus, TriangleAlert, X } from "lucide-react"
import { useState } from "react"
import { Segmented, StatusMark } from "@/components/lab/bits"
import { fmtMs } from "@/lib/format"
import { failureText } from "@/lib/outcome"
import { modelFor } from "@/lib/models"
import { cn } from "@/lib/utils"
import { useCurrent, useLab } from "@/store/lab"
import type { TraceStage } from "@/types/wire"

const MARK = {
  ok: [Check, "text-good", "Passed"],
  warn: [TriangleAlert, "text-miss", "Passed with warnings"],
  error: [X, "text-bad", "Failed"],
  skipped: [Minus, "text-muted-foreground", "Skipped"],
} as const

export function TraceTab() {
  const { selected, inspectModel, set, models } = useLab()
  const current = useCurrent()
  const id = selected.find((m) => m === inspectModel) ?? selected[0]
  const state = id ? current?.models[id] : undefined
  const result = state?.result ?? state?.previous
  if (!id)
    return current?.trace ? (
      <Stages stages={current.trace} />
    ) : (
      <p className="p-3 text-muted-foreground">Run the reader to see the execution trace.</p>
    )
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 overflow-auto border-b px-2 py-1.5">
        <Segmented
          label="Model"
          value={id}
          onChange={(m) => set({ inspectModel: m })}
          options={selected.map((m) => ({ value: m, label: modelFor(m, models, current).name }))}
        />
      </div>
      {!result ? (
        <div className="p-3 text-muted-foreground">
          {state ? <StatusMark status={state.status} /> : "Run this model to see its trace."}
        </div>
      ) : (
        <>
          {state?.previous && <p className="p-2 text-xs text-muted-foreground">Showing the previous trace</p>}
          {result.run.fallback && (
            <div className="border-b bg-bad-tint px-3 py-2 text-xs">
              <p className="font-medium text-bad">{failureText(result).title}</p>
              <p>{failureText(result).detail}</p>
              <p className="mt-1 font-mono text-meta text-muted-foreground">
                {result.run.reason} · parser fallback
              </p>
            </div>
          )}
          {result.run.trace && <Stages key={id} stages={result.run.trace} />}
        </>
      )}
    </div>
  )
}
function Stages({ stages }: { stages: TraceStage[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const total = stages.reduce((n, s) => n + s.ms, 0)
  const most = Math.max(1, ...stages.map((s) => s.ms))
  return (
    <ol>
      {stages.map((s) => {
        const [Icon, color, label] = MARK[s.status]
        const on = open === s.id
        return (
          <li key={s.id} className="border-b">
            <button
              type="button"
              aria-expanded={on}
              onClick={() => setOpen(on ? null : s.id)}
              className="block w-full px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className="flex items-center gap-1.5">
                {on ? (
                  <ChevronDown className="size-3 text-muted-foreground" />
                ) : (
                  <ChevronRight className="size-3 text-muted-foreground" />
                )}
                <Icon className={cn("size-3.5", color)} aria-label={label} />
                <span className={cn(s.status === "skipped" && "text-muted-foreground")}>{s.label}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">
                  {s.status === "skipped" ? "skipped" : fmtMs(s.ms)}
                </span>
              </span>
              <span className="mt-1 ml-8 block h-0.5 rounded-full bg-accent">
                <span
                  className={cn(
                    "block h-0.5 rounded-full",
                    s.status === "error" ? "bg-bad" : "bg-muted-foreground",
                  )}
                  style={{ width: `${Math.max(s.ms ? 1 : 0, (100 * s.ms) / most)}%` }}
                />
              </span>
              {s.note && (
                <span
                  className={cn(
                    "mt-1 ml-8 block text-xs break-words text-muted-foreground",
                    !on && "line-clamp-2",
                  )}
                >
                  {s.note}
                </span>
              )}
            </button>
            {on && (
              <div className="space-y-2 bg-muted px-3 py-2 text-xs">
                {s.input === undefined && s.output === undefined && (
                  <p className="text-muted-foreground">
                    {s.status === "skipped"
                      ? "This stage did not run."
                      : "Only timing was recorded for this stage."}
                  </p>
                )}
                {(["input", "output"] as const).map(
                  (k) =>
                    s[k] !== undefined && (
                      <div key={k}>
                        <h3 className="text-muted-foreground capitalize">{k}</h3>
                        <pre className="mt-0.5 max-h-60 overflow-auto rounded-sm border bg-background p-2 font-mono break-words whitespace-pre-wrap">
                          {s[k]}
                        </pre>
                      </div>
                    ),
                )}
              </div>
            )}
          </li>
        )
      })}
      <li className="flex px-3 py-1.5 text-xs text-muted-foreground">
        <span>Total</span>
        <span className="ml-auto font-mono tabular-nums">{fmtMs(total)}</span>
      </li>
    </ol>
  )
}
