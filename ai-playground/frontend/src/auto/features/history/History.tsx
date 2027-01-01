import { Trash2 } from "lucide-react"
import { PageHead, TD, TH } from "@/components/lab/Page"
import { Button } from "@/components/ui/button"
import { compare } from "@/auto/features/playground/useColumns"
import { fmtWhen } from "@/lib/format"
import { cn } from "@/lib/utils"
import { useLab } from "@/auto/store/lab"

export default function History() {
  const { runs, openRun, removeRun, set } = useLab()
  return (
    <div className="flex h-full flex-col">
      <PageHead title="History">Kept in memory until the local server stops</PageHead>
      <div className="relative min-h-0 flex-1 overflow-auto">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              {["Run", "When", "Application", "Columns", ""].map((h) => (
                <th key={h} className={TH}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => {
              const d = compare(r)
              return (
                <tr key={r.id} className="align-top hover:bg-muted">
                  <td className={TD}>
                    <button
                      type="button"
                      onClick={() => openRun(r.id)}
                      className="text-left font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {r.name}
                      {r.rescored && " · Rescored"}
                    </button>
                  </td>
                  <td className={cn(TD, "whitespace-nowrap text-muted-foreground")}>
                    {fmtWhen(r.createdAt)}
                  </td>
                  <td className={TD}>{d.app.company}</td>
                  <td className={TD}>
                    {d.columns.map((c) => (
                      <div key={c.config.id} className="flex gap-3">
                        <span className={cn("w-48 truncate", c.best && "font-medium")}>{c.config.label}</span>
                        <span className="w-24 text-muted-foreground tabular-nums">
                          {c.play.previous
                            ? "Previous result"
                            : d.key
                              ? `${c.summary.final.right}/${c.summary.final.total} right`
                              : "No key"}
                        </span>
                        <span
                          className={cn(
                            "w-20 tabular-nums",
                            c.summary.critical ? "text-bad" : "text-muted-foreground",
                          )}
                        >
                          {!c.play.previous &&
                            (d.key ? c.summary.critical + " critical" : c.summary.toReview + " to review")}
                        </span>
                        <span className="text-muted-foreground">
                          {c.play.status === "done"
                            ? c.result.stopped
                              ? "Stopped early"
                              : ""
                            : { running: "Running", failed: "Failed", canceled: "Canceled" }[c.play.status]}
                        </span>
                      </div>
                    ))}
                  </td>
                  <td className={cn(TD, "text-right")}>
                    {r.from ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => set({ page: "experiments", experimentId: r.from!.experimentId })}
                      >
                        Open batch
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        disabled={!!r.from || d.columns.some((c) => c.play.status === "running")}
                        aria-label={`Delete ${r.name}`}
                        onClick={() => removeRun(r.id)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!runs.length && (
          <p className="p-6 text-muted-foreground">
            No runs yet. Compare models in the Playground and the run appears here.
          </p>
        )}
      </div>
    </div>
  )
}
