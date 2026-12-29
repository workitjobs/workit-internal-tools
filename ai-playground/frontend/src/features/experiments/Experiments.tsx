import { RotateCw, Square } from "lucide-react"
import { useMemo, useState } from "react"
import { Segmented, StatusMark } from "@/components/lab/bits"
import { PageHead, TD, TH } from "@/components/lab/Page"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SECTION_LABELS } from "@/lib/compare"
import { fmtCost, fmtInt, fmtPct, fmtSeconds, fmtWhen, pct, plural } from "@/lib/format"
import { STATUS_TEXT } from "@/lib/outcome"
import { cn } from "@/lib/utils"
import { useEvaluations } from "@/store/evaluations"
import { changedSettings } from "@/lib/config"
import { useLab } from "@/store/lab"
import type { EvalItem, Evaluation } from "@/types/lab"
import type { Section } from "@/types/wire"
import { settled, summarize } from "./summary"

export default function Experiments() {
  const { evaluations, evalId, select, live, action, pending, error } = useEvaluations()
  const go = useLab((s) => s.go)
  const e = evaluations.find((x) => x.id === evalId) ?? evaluations[0]
  if (!e)
    return (
      <div className="flex h-full flex-col">
        <PageHead title="Experiments" />
        <div className="p-6">
          <p className="text-muted-foreground">
            No dataset evaluations yet. Run your models on the standard set to compare them across layouts.
          </p>
          <Button size="sm" className="mt-3" onClick={() => go("datasets")}>
            Set up an evaluation
          </Button>
        </div>
      </div>
    )
  const online = live.includes(e.id)
  const items = Object.values(e.items)
  const done = items.filter(settled).length
  const failed = items.filter((i) => settled(i) && i.status !== "completed").length
  const canceled = items.filter((i) => i.status === "canceled").length
  return (
    <div className="flex h-full flex-col">
      <PageHead
        title="Experiments"
        actions={
          <>
            {e.state === "running" ? (
              <Button
                variant="outline"
                size="xs"
                className="h-7"
                disabled={pending || !online}
                onClick={() => action(e.id, "cancel")}
              >
                <Square className="fill-current" />
                Cancel
              </Button>
            ) : (
              failed + canceled > 0 && (
                <Button
                  variant="outline"
                  size="xs"
                  className="h-7"
                  disabled={pending || !online || evaluations.some((j) => j.state === "running")}
                  onClick={() => action(e.id, "retry")}
                >
                  <RotateCw />
                  {canceled ? `Finish ${failed + canceled} remaining` : `Rerun ${failed} failed`}
                </Button>
              )
            )}
            {e.state !== "running" && (
              <Button
                variant="ghost"
                size="xs"
                disabled={pending}
                onClick={() => {
                  if (window.confirm("Remove this evaluation and its saved comparisons?"))
                    void action(e.id, "delete")
                }}
              >
                Delete
              </Button>
            )}
            <Button size="xs" className="h-7" onClick={() => go("datasets")}>
              New evaluation
            </Button>
          </>
        }
      >
        <Select value={e.id} onValueChange={(v) => select(v)}>
          <SelectTrigger
            size="sm"
            aria-label="Evaluation"
            className="h-7 text-xs text-foreground shadow-none"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {evaluations.map((x) => (
              <SelectItem key={x.id} value={x.id} className="text-xs">
                {plural(x.cases.length, "resume")} · {plural(x.models.length, "model")} ·{" "}
                {fmtWhen(x.created_at)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHead>
      <div className="min-h-0 flex-1 overflow-auto">
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 text-xs text-muted-foreground tabular-nums"
          aria-live="polite"
        >
          <span className="text-foreground">
            {e.state === "running" ? "Running" : e.state === "done" ? "Finished" : "Canceled"} · {done} of{" "}
            {items.length} requests
          </span>
          <span className={cn(failed > 0 && "text-bad")}>{failed} failed</span>
          <span>
            {plural(e.cases.length, "resume")}, {plural(e.models.length, "model")}
          </span>
          {e.git && (
            <span className="font-mono">
              {e.git.branch} {e.git.commit}
              {e.git.dirty && "*"}
            </span>
          )}
          <span>{changedSettings(e.config).join(" · ")}</span>
          {error && (
            <span role="alert" className="text-bad">
              {error}
            </span>
          )}
          {!online && <span>Saved summary only. Case results stay on the originating server.</span>}
          {e.finished_at && <span>Took {Math.round((e.finished_at - e.created_at) / 1000)}s</span>}
        </div>
        <div
          className="mx-4 mt-2 h-1 overflow-hidden rounded-full bg-accent"
          role="progressbar"
          aria-label="Evaluation progress"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={done}
        >
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${(100 * done) / items.length}%` }}
          />
        </div>
        <Models e={e} />
        <Cases e={e} />
      </div>
    </div>
  )
}

function Models({ e }: { e: Evaluation }) {
  const rows = useMemo(() => summarize(e), [e])
  const sections = [...new Set(rows.flatMap((r) => Object.keys(r.bySection)))] as Section[]
  const best = Math.max(...rows.map((r) => r.ai ?? 0))
  return (
    <div className="mt-4 overflow-x-auto border-t">
      <table className="w-full border-separate border-spacing-0">
        <thead>
          <tr>
            {[
              "Model",
              "Progress",
              "AI accuracy",
              "Combined",
              "Median time",
              "Tokens in / out",
              "Est. cost",
            ].map((h, i) => (
              <th key={h} className={cn(TH, "static px-2 first:pl-4", i > 1 && "text-right")}>
                {h}
              </th>
            ))}
            {sections.map((s) => (
              <th key={s} className={cn(TH, "static px-2 text-right", s === sections[0] && "border-l")}>
                {SECTION_LABELS[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={cn(TD, "px-2 first:pl-4 font-medium whitespace-nowrap")}>{e.labels[r.id]}</td>
              <td className={cn(TD, "px-2 first:pl-4 whitespace-nowrap")}>
                <span className="flex items-center gap-2 text-xs">
                  <span className="flex h-1.5 w-14 overflow-hidden rounded-full bg-accent">
                    <span
                      className="bg-muted-foreground"
                      style={{ width: `${(100 * (r.done - r.failed)) / r.total}%` }}
                    />
                    <span className="bg-bad" style={{ width: `${(100 * r.failed) / r.total}%` }} />
                  </span>
                  {r.done}/{r.total}
                  {r.cached > 0 && <span>{r.cached} cached</span>}
                  {r.backups > 0 && <span>{r.backups} via backup</span>}
                  {r.failed > 0 && <span className="text-bad">{r.failed} failed</span>}
                </span>
              </td>
              <td
                className={cn(
                  TD,
                  "px-2 first:pl-4 text-right",
                  r.ai !== null && r.ai === best && rows.length > 1 && "font-semibold text-good",
                )}
              >
                {fmtPct(r.ai)}
              </td>
              <td className={cn(TD, "px-2 first:pl-4 text-right")}>{fmtPct(r.combined)}</td>
              <td className={cn(TD, "px-2 first:pl-4 text-right")}>
                {r.seconds === null ? "—" : fmtSeconds(r.seconds)}
              </td>
              <td className={cn(TD, "px-2 first:pl-4 text-right whitespace-nowrap")}>
                {fmtInt(r.input)} / {fmtInt(r.output)}
              </td>
              <td className={cn(TD, "px-2 first:pl-4 text-right")}>{fmtCost(r.cost)}</td>
              {sections.map((s) => {
                const b = r.bySection[s]
                const v = b ? (100 * b[0]) / b[1] : null
                return (
                  <td
                    key={s}
                    className={cn(
                      TD,
                      "px-2 first:pl-4 text-right",
                      s === sections[0] && "border-l",
                      v !== null && v < 80 && "bg-bad-tint text-bad",
                    )}
                  >
                    {v === null ? "—" : `${v.toFixed(0)}%`}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-4 py-2 text-xs text-muted-foreground">
        Accuracy pools every answer-key field across the set. A parser fallback counts as an empty AI reading.
        The combined score includes the parser. Section scores show AI accuracy. Times exclude cached replies.
        Usage and cost cover the latest run of each cell.
      </p>
    </div>
  )
}

function Cases({ e }: { e: Evaluation }) {
  const { openEvalCase, documents, opening } = useLab()
  const online = useEvaluations((s) => s.live.includes(e.id))
  const canOpen = (id: string) =>
    online &&
    !opening &&
    row(id).every((i) => i.status !== "waiting" && i.status !== "running") &&
    row(id).some((i) => i.combined)
  const [filter, setFilter] = useState<"all" | "failed" | "split">("all")
  const row = (id: string) => e.models.map((m) => e.items[`${id}/${m}`])
  const spread = (items: EvalItem[]) => {
    const v = items.filter((i) => i.status === "completed").map((i) => pct(i.ai)!)
    return v.length > 1 ? Math.max(...v) - Math.min(...v) : 0
  }
  const ids = e.cases.filter(
    (id) =>
      filter === "all" ||
      (filter === "failed"
        ? row(id).some((i) => settled(i) && i.status !== "completed")
        : spread(row(id)) >= 10),
  )
  return (
    <div className="border-t">
      <div className="flex items-center gap-3 px-4 py-2">
        <h2 className="font-semibold">Test cases</h2>
        <Segmented
          label="Filter cases"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "failed", label: "With failures" },
            { value: "split", label: "Models 10+ points apart" },
          ]}
        />
        <span className="text-xs text-muted-foreground">
          AI accuracy. Select a row to compare the models on it.
        </span>
      </div>
      <table className="w-full border-separate border-spacing-0 border-t">
        <thead>
          <tr>
            <th className={TH}>Resume</th>
            {e.models.map((m) => (
              <th key={m} className={cn(TH, "text-right")}>
                {e.labels[m]}
              </th>
            ))}
            <th className={cn(TH, "text-right")}>Apart by</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => (
            <tr
              key={id}
              onClick={() => canOpen(id) && openEvalCase(e, id)}
              className={canOpen(id) ? "cursor-pointer hover:bg-muted" : ""}
            >
              <td className={TD}>
                <button
                  type="button"
                  disabled={!canOpen(id)}
                  className="font-mono text-xs outline-none enabled:hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {documents[id]?.file ?? id}
                </button>
              </td>
              {row(id).map((i) => (
                <td key={i.model} className={cn(TD, "text-right tabular-nums")}>
                  {i.status === "completed" ? (
                    <span className={cn(pct(i.ai)! < 80 && "text-bad")}>
                      {fmtPct(pct(i.ai))}
                      {i.cached && " · cached"}
                      {i.answered_by && i.answered_by !== e.labels[i.model] && " · via " + i.answered_by}
                    </span>
                  ) : (
                    <span
                      className={cn("inline-flex", settled(i) && "text-bad")}
                      title={
                        i.error ??
                        (settled(i)
                          ? `${STATUS_TEXT[i.status]}. The parser scored ${fmtPct(pct(i.combined))}.`
                          : undefined)
                      }
                    >
                      <StatusMark status={i.status} />
                    </span>
                  )}
                </td>
              ))}
              <td className={cn(TD, "text-right text-muted-foreground tabular-nums")}>
                {spread(row(id)) ? `${spread(row(id)).toFixed(1)} pts` : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!ids.length && <p className="p-4 text-muted-foreground">No case fits this filter.</p>}
    </div>
  )
}
