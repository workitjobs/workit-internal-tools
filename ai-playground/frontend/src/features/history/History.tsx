import { mixedPrompts } from "@/lib/prompts"
import { GitCompare, Trash2 } from "lucide-react"
import { useState } from "react"
import { StatusMark } from "@/components/lab/bits"
import { PageHead, TD, TH } from "@/components/lab/Page"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { fmtPct, fmtSeconds, fmtWhen, pct } from "@/lib/format"
import { sourceLabel, durationOf } from "@/lib/outcome"
import { cn } from "@/lib/utils"
import { useLab } from "@/store/lab"
import type { Experiment } from "@/types/lab"

export default function History() {
  const { experiments, openExperiment, remove, go } = useLab()
  const [picked, setPicked] = useState<string[]>([])
  const chosen = experiments.filter((e) => picked.includes(e.id)).sort((a, b) => b.createdAt - a.createdAt)
  const sameFile = chosen.length === 2 && chosen[0].source.id === chosen[1].source.id
  const hint =
    chosen.length < 2
      ? "Select two runs on the same resume to compare them"
      : chosen.length > 2
        ? "Select only two runs"
        : !sameFile
          ? "These runs read different resumes"
          : null
  return (
    <div className="flex h-full flex-col">
      <PageHead
        title="History"
        actions={
          <>
            <span className="text-xs text-muted-foreground">{hint}</span>
            <Button
              size="xs"
              className="h-7"
              disabled={!!hint}
              onClick={() => openExperiment(chosen[0].id, chosen[1].id)}
            >
              <GitCompare />
              Compare runs
            </Button>
          </>
        }
      >
        Kept in this browser: the last 20 comparisons
      </PageHead>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th className={cn(TH, "w-8 pr-0")} />
              <th className={TH}>Name</th>
              <th className={TH}>When</th>
              <th className={TH}>Resume</th>
              <th className={TH}>WorkIt checkout</th>
              <th className={TH}>Models and AI accuracy</th>
              <th className={cn(TH, "text-right")}>Slowest model</th>
              <th className={TH} />
            </tr>
          </thead>
          <tbody>
            {experiments.map((r) => (
              <tr key={r.id} className="align-top hover:bg-muted">
                <td className={cn(TD, "pr-0")}>
                  {
                    <Checkbox
                      aria-label={`Select ${r.name}`}
                      checked={picked.includes(r.id)}
                      onCheckedChange={() =>
                        setPicked((p) => (p.includes(r.id) ? p.filter((x) => x !== r.id) : [...p, r.id]))
                      }
                    />
                  }
                </td>
                <td className={TD}>
                  <button
                    type="button"
                    onClick={() => openExperiment(r.id)}
                    className="text-left font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {r.name}
                  </button>
                  {mixedPrompts(r) && <div className="text-xs text-miss">Different prompts</div>}
                </td>
                <td className={cn(TD, "whitespace-nowrap text-muted-foreground")}>{fmtWhen(r.createdAt)}</td>
                <td className={cn(TD, "font-mono text-xs")}>{r.source.file}</td>
                <td className={cn(TD, "font-mono text-xs text-muted-foreground")}>
                  {r.git ? (
                    <>
                      {r.git.branch} {r.git.commit}
                      {r.git.dirty && "*"}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className={TD}>
                  <RunModels e={r} />
                </td>
                <td className={cn(TD, "text-right tabular-nums")}>{slowest(r)}</td>
                <td className={cn(TD, "text-right whitespace-nowrap")}>
                  <Button variant="ghost" size="xs" onClick={() => openExperiment(r.id)}>
                    Open
                  </Button>
                  {
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Delete ${r.name}`}
                      title="Delete"
                      onClick={() => remove(r.id)}
                    >
                      <Trash2 />
                    </Button>
                  }
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!experiments.length && (
          <div className="p-6">
            <p className="text-muted-foreground">No runs yet. Every comparison you run is kept here.</p>
            <Button size="sm" className="mt-3" onClick={() => go("playground")}>
              Open the playground
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

function slowest(e: Experiment) {
  const times = Object.values(e.models)
    .flatMap((m) =>
      m.result && !m.result.run.fallback && !m.result.run.cached ? [durationOf(m.result)] : [],
    )
    .sort((a, b) => b.seconds - a.seconds)
  return times[0] ? `${fmtSeconds(times[0].seconds)}${times[0].cut ? " (cut off)" : ""}` : "—"
}
const line = "flex flex-wrap gap-x-4 gap-y-0.5 text-xs"
function RunModels({ e }: { e: Experiment }) {
  if (!e.modelIds.length)
    return (
      <span className="text-xs text-muted-foreground">
        {e.parserError ?? (e.finished ? "Rule-based parser only" : "Reading…")}
        {e.parser?.score && `, ${fmtPct(pct(e.parser.score))}`}
      </span>
    )
  return (
    <span className={line}>
      {e.modelIds.map((id) => {
        const m = e.models[id]
        const v = m?.status === "completed" ? pct(m.result?.run.ai?.score) : null
        return (
          <span key={id} className="inline-flex items-center gap-1">
            {m.model.name}
            {sourceLabel(m.result?.run) && <span className="text-miss">{sourceLabel(m.result?.run)}</span>}
            {v !== null ? (
              <span className="font-medium tabular-nums">{fmtPct(v)}</span>
            ) : (
              m && <StatusMark status={m.status} />
            )}
          </span>
        )
      })}
    </span>
  )
}
