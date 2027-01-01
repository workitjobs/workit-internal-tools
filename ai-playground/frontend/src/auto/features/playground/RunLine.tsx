import { ArrowLeft, Pause, Play, Square, StepForward, Trophy } from "lucide-react"
import { Tip } from "@/auto/components/lab/bits"
import { Button } from "@/components/ui/button"
import { fmtWhen, plural } from "@/lib/format"
import { isRunning, useLab } from "@/auto/store/lab"
import type { Comparison } from "./useColumns"

/** While it runs: the controls. Afterwards: the answer to "which model did best?". */
export function RunLine({ data }: { data: Comparison }) {
  const { paused, pause, set, stepOnce, cancel } = useLab()
  const { run, columns, key } = data
  const left = columns.filter((c) => c.play.status === "running").length
  return (
    <div
      role="status"
      className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-2.5 py-1 text-xs"
    >
      {run.rescored && <span>Rescored</span>}
      {run.from && (
        <Button
          variant="ghost"
          size="xs"
          onClick={() => set({ page: "experiments", experimentId: run.from!.experimentId })}
        >
          <ArrowLeft />
          Back to batch
        </Button>
      )}
      {isRunning(run) ? (
        <>
          <span className="font-medium">{paused ? "Paused" : "Running"}</span>
          <span className="text-muted-foreground">
            {columns.length - left} of {columns.length} columns finished
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <Button variant="outline" size="xs" onClick={pause}>
              {paused ? <Play /> : <Pause />}
              {paused ? "Resume" : "Pause"}
            </Button>
            <Tip text="Allow one more question to start, then pause (N)">
              <Button variant="outline" size="xs" onClick={stepOnce}>
                <StepForward />
                Step
              </Button>
            </Tip>
            <Button variant="outline" size="xs" onClick={() => cancel()}>
              <Square className="fill-current" />
              Cancel all
            </Button>
          </span>
        </>
      ) : (
        <>
          <Answer data={data} hasKey={!!key} />
          <span className="ml-auto text-muted-foreground">
            {run.name}, {fmtWhen(run.createdAt)}
          </span>
        </>
      )}
    </div>
  )
}

function Answer({ data, hasKey }: { data: Comparison; hasKey: boolean }) {
  if (!hasKey)
    return (
      <span>
        <span className="font-medium">No answer key.</span> You can see where models disagree or fail, not
        which one is right.
      </span>
    )
  const top = data.columns.filter((c) => c.best)
  if (!top.length)
    return <span className="text-muted-foreground">Not enough finished columns to name a best one.</span>
  const s = top[0].summary
  return (
    <Tip text="Among columns that reached the review screen: fewest critical mistakes, then most fields right.">
      <span tabIndex={0} className="flex items-center gap-1.5">
        <Trophy className="size-3.5 text-brand-ink" />
        <span>
          {data.columns.some((c) => c.play.status !== "done") && "Of the finished columns, "}
          <span className="font-medium">
            {top.map((c) => c.config.label).join(" and ")} {top.length > 1 ? "tied" : "did best"}.
          </span>{" "}
          {plural(s.critical, "critical mistake")}, {s.final.right} of {s.final.total} fields right
        </span>
      </span>
    </Tip>
  )
}
