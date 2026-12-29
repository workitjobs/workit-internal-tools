import { LoaderCircle, Square } from "lucide-react"
import { CauseTag, ToneIcon } from "@/auto/components/lab/bits"
import { PageHead, TD } from "@/components/lab/Page"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { rowsOf } from "@/auto/features/playground/useColumns"
import { fmtWhen } from "@/lib/format"
import { cn } from "@/lib/utils"
import { getCase, getColumn, getKey } from "@/auto/services/lab"
import { best, judge, summarize, type Summary } from "@/auto/lib/score"
import { control, useLab, mutate } from "@/auto/store/lab"
import type { Config, Experiment } from "@/auto/types"

const summaryOf = (e: Experiment, c: Config, id: string) => {
  const p = getColumn(e, id, c)
  const t = {
    elapsed: p.elapsed,
    total: p.elapsed,
    done: p.status === "done",
    started: p.status === "running",
  }
  return {
    ...t,
    col: p.result,
    summary: summarize(getCase(id), getKey(id), p.result, t.elapsed, t.done),
  }
}
/** Adds finished applications only, so a half-filled form never lowers a score. */
export function totals(e: Experiment, c: Config) {
  const done = e.caseIds.map((id) => summaryOf(e, c, id)).filter((x) => x.done)
  const add = (f: (s: Summary) => number) => done.reduce((n, x) => n + f(x.summary), 0)
  return {
    cases: done.length,
    ms: done.reduce((n, x) => n + x.total, 0),
    stopped: done.filter((x) => x.col.stopped).length,
    summary: {
      toReview: add((s) => s.toReview),
      critical: add((s) => s.critical),
      calls: add((s) => s.calls),
      noReply: add((s) => s.noReply),
      needsYou: add((s) => s.needsYou),
      final: { right: add((s) => s.final.right), total: add((s) => s.final.total) },
      decisions: { right: add((s) => s.decisions.right), total: add((s) => s.decisions.total) },
      drafts: { right: add((s) => s.drafts.right), total: add((s) => s.drafts.total) },
    } as Summary,
  }
}

export default function Experiments() {
  const { experiments, experimentId, withRules, set, openFromExperiment } = useLab()
  const found = experiments.find((x) => x.id === experimentId) ?? experiments[0]
  const e = found && {
    ...found,
    configs: found.configs.filter((c) => found.configs.length === 1 || withRules || c.model !== "rules"),
  }
  if (!e)
    return (
      <div className="flex h-full flex-col">
        <PageHead title="Experiments" />
        <div className="p-6 text-muted-foreground">
          <p>An experiment runs the same configurations over several applications.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => set({ page: "datasets" })}>
            Choose applications
          </Button>
        </div>
      </div>
    )
  const all = e.configs.map((c) => ({ c, ...totals(e, c) }))
  const winners =
    e.state === "done" &&
    e.caseIds.every((id) => !!getKey(id)) &&
    all.every((x) => x.cases === e.caseIds.length)
      ? best(
          all
            .filter((x) => x.c.model !== "rules")
            .map((x) => ({
              id: x.c.id,
              summary: x.summary,
              stopped: x.stopped > 0,
              finished: x.summary.calls > x.summary.noReply,
            })),
        )
      : []
  const scored = e.caseIds.filter((id) => !!getKey(id)).length
  const part = Math.min(1, e.elapsed)
  const lines: [string, (x: (typeof all)[number]) => string][] = [
    ["Finished", (x) => `${x.cases}/${e.caseIds.length}${x.stopped ? `, ${x.stopped} stopped early` : ""}`],
    ["Fields right", (x) => `${x.summary.final.right}/${x.summary.final.total}`],
    [
      "Model decisions right",
      (x) => (x.c.model === "rules" ? "–" : `${x.summary.decisions.right}/${x.summary.decisions.total}`),
    ],
    [
      "Drafts passing checks",
      (x) => (x.c.model === "rules" ? "–" : `${x.summary.drafts.right}/${x.summary.drafts.total}`),
    ],
    ["No reply", (x) => (x.c.model === "rules" ? "–" : String(x.summary.noReply))],
    ["To review", (x) => String(x.summary.toReview)],
    ["Critical mistakes", (x) => String(x.summary.critical)],
    ["Time", (x) => `${(x.ms / 1000).toFixed(1)}s`],
  ]
  return (
    <div className="flex h-full flex-col">
      <PageHead
        title="Experiments"
        actions={
          <>
            {e.state === "running" && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => e.runs.forEach((r) => control(r.id, "cancel"))}
              >
                <Square className="fill-current" />
                Cancel
              </Button>
            )}
            {e.state !== "running" && (
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  if (window.confirm("Delete this batch and all its runs?"))
                    void mutate("/batches/" + e.id, "DELETE")
                }}
              >
                Delete batch
              </Button>
            )}
            <Select value={e.id} onValueChange={(v) => set({ experimentId: v })}>
              <SelectTrigger size="sm" aria-label="Experiment" className="h-7 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {experiments.map((x) => (
                  <SelectItem key={x.id} value={x.id} className="text-xs">
                    {x.name}, {fmtWhen(x.createdAt)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="xs" className="h-7" onClick={() => set({ page: "datasets" })}>
              New experiment
            </Button>
          </>
        }
      >
        <span className="mr-2">
          {scored} of {e.caseIds.length} scored{e.runs.some((r) => r.rescored) && " · Rescored"}
        </span>
        <span role="status">
          {e.state === "running"
            ? `Running, ${Math.round(100 * part)}%`
            : e.state === "canceled"
              ? "Canceled. Finished applications are kept"
              : winners.length
                ? `${all
                    .filter((x) => winners.includes(x.c.id))
                    .map((x) => x.c.label)
                    .join(
                      " and ",
                    )} ${winners.length > 1 ? "tied" : "did best"}: fewest critical mistakes, then most fields right`
                : "Finished"}
        </span>
      </PageHead>
      <div className="h-0.5 shrink-0 bg-secondary">
        <div className="h-full bg-primary transition-[width]" style={{ width: `${100 * part}%` }} />
      </div>
      <div className="relative min-h-0 flex-1 overflow-auto">
        <table
          className="w-full table-fixed border-separate border-spacing-0"
          style={{ minWidth: 200 + e.configs.length * 210 }}
        >
          <colgroup>
            <col style={{ width: 200 }} />
            {e.configs.map((c) => (
              <col key={c.id} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="sticky left-0 border-r bg-background px-3 pt-2 text-left text-xs font-normal text-muted-foreground">
                All applications
              </th>
              {all.map((x) => (
                <th
                  key={x.c.id}
                  className="truncate border-r bg-background px-3 pt-2 text-left font-semibold"
                >
                  {x.c.label}
                </th>
              ))}
            </tr>
            {lines
              .filter(
                ([name]) =>
                  scored > 0 ||
                  (!name.includes("right") && !name.includes("Drafts") && name !== "Critical mistakes"),
              )
              .map(([label, f], i) => (
                <tr key={label} className="text-xs">
                  <th
                    scope="row"
                    className={cn(
                      "sticky left-0 border-r bg-background px-3 py-px text-left font-normal text-muted-foreground",
                      i === lines.length - 1 && "border-b pb-2",
                    )}
                  >
                    {label}
                  </th>
                  {all.map((x) => (
                    <td
                      key={x.c.id}
                      className={cn(
                        "border-r bg-background px-3 py-px tabular-nums",
                        i === lines.length - 1 && "border-b pb-2",
                        label === "Critical mistakes" && x.summary.critical > 0 && "font-semibold text-bad",
                      )}
                    >
                      {f(x)}
                    </td>
                  ))}
                </tr>
              ))}
          </thead>
          <tbody>
            {e.caseIds.map((id) => {
              const app = getCase(id)
              const key = getKey(id)
              const rows = rowsOf(
                app,
                key,
                e.configs.map((c) => getColumn(e, id, c).result),
              )
              return (
                <tr key={id} className="align-top">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-b bg-background px-3 py-2 text-left font-normal"
                  >
                    <div className="font-medium">{app.company}</div>
                    <div className="text-xs text-muted-foreground">
                      {app.layout}, {app.difficulty.toLowerCase()}
                    </div>
                    {!getKey(id) && <div className="text-xs text-miss">No answer key</div>}
                  </th>
                  {e.configs.map((c) => {
                    const x = summaryOf(e, c, id)
                    if (!x.done)
                      return (
                        <td key={c.id} className={cn(TD, "border-r text-xs text-muted-foreground")}>
                          {x.started && e.state === "running" ? (
                            <span className="flex items-center gap-1.5 text-brand-ink">
                              <LoaderCircle className="size-3 animate-spin" />
                              {x.summary.reached} of {x.summary.rows}
                            </span>
                          ) : e.state === "running" ? (
                            "Waiting"
                          ) : (
                            <button className="underline" onClick={() => openFromExperiment(e.id, id)}>
                              {getColumn(e, id, c).status === "failed" ? "Failed" : "Not finished"}
                            </button>
                          )}
                        </td>
                      )
                    const problems = rows.flatMap((r) => {
                      const got = x.col.rows[r.id]
                      const v = got && judge(got, r.expected, r.field, !!key)
                      return v &&
                        (v.tone === "bad" || v.draft === "problem" || v.critical || v.final === false)
                        ? [{ r, v }]
                        : []
                    })
                    return (
                      <td key={c.id} className={cn(TD, "border-r")}>
                        <button
                          type="button"
                          onClick={() => openFromExperiment(e.id, id)}
                          className="text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {getKey(id) ? (
                            <span className="font-medium">
                              {x.summary.final.right}/{x.summary.final.total} right
                            </span>
                          ) : (
                            <span>Not scored · {x.summary.toReview} to review</span>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            · {x.summary.needsYou} need you
                          </span>
                        </button>
                        {x.col.stopped && <div className="text-xs text-bad">Stopped early</div>}
                        <ul className="mt-1 space-y-0.5">
                          {problems.map(({ r, v }) => (
                            <li key={r.id}>
                              <button
                                type="button"
                                title={`${r.label}: ${v.short}`}
                                onClick={() => openFromExperiment(e.id, id, { rowId: r.id, configId: c.id })}
                                className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 rounded-sm px-1 py-0.5 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <ToneIcon tone={v.tone} className="size-3" />
                                <span
                                  className={cn("min-w-0 flex-1 truncate", v.critical && "font-semibold")}
                                >
                                  {r.label}
                                </span>
                                {v.cause && (
                                  <span className="text-bad">
                                    <CauseTag cause={v.cause} />
                                  </span>
                                )}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="p-3 text-xs text-muted-foreground">
          {scored > 0 && "Bold problems are critical. "}Select a problem to open its field. Nothing runs
          again.
        </p>
      </div>
    </div>
  )
}
