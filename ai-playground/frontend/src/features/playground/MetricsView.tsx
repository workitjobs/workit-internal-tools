import type { ReactNode } from "react"
import { StatusMark } from "@/components/lab/bits"
import { fmtCost, fmtInt, fmtPct, fmtSeconds, pct } from "@/lib/format"
import { sourceLabel, durationOf, tokensOf } from "@/lib/outcome"
import { modelFor } from "@/lib/models"
import { cn } from "@/lib/utils"
import { useLab } from "@/store/lab"
import type { ModelResult } from "@/types/lab"
import type { Comparison } from "./columns"

const FIELD: Record<string, string> = {
  section: "Section",
  title: "Titles",
  organization: "Organizations",
  location: "Locations",
  degree: "Degrees",
  field_of_study: "Majors",
  gpa: "GPA",
  start: "Start dates",
  end: "End dates",
  date: "Award dates",
  issuer: "Issuers",
  bullets: "Bullets",
  coursework: "Coursework",
  tools: "Technologies",
}
interface Metric {
  label: string
  hint?: string
  value: (r: ModelResult) => number | null
  show: (v: number, r?: ModelResult) => ReactNode
  best?: "high" | "low"
  parser?: number | null
}

export function MetricsView({ data }: { data: Comparison }) {
  const { selected, models } = useLab()
  const cols = selected.map((id) => {
    const state = data.experiment?.models[id] ?? null
    return { id, model: modelFor(id, models, data.experiment), state, result: state?.result ?? null }
  })
  const parser = data.experiment?.parser ?? null
  const ai = (r: ModelResult) => (r.run.fallback ? null : r.run.ai)
  const key = !!data.answer && !!parser?.score
  const speed: Metric[] = [
    {
      label: "Duration",
      hint: "Time to an accepted reply, including retries",
      value: (r) => (r.run.fallback || r.run.cached ? null : durationOf(r).seconds),
      show: (v) => fmtSeconds(v),
      best: "low",
    },
    { label: "Input tokens", value: (r) => tokensOf(r.run)?.input ?? null, show: fmtInt },
    { label: "Output tokens", value: (r) => tokensOf(r.run)?.output ?? null, show: fmtInt },
    {
      label: "Est. cost",
      hint: "USD at WorkIt's configured token prices",
      value: (r) => r.run.cost_usd ?? null,
      show: fmtCost,
      parser: 0,
    },
    { label: "Attempts", value: (r) => r.run.attempts.length, show: (v) => v },
  ]
  const quality: Metric[] = key
    ? [
        {
          label: "AI accuracy",
          hint: "Answer-key fields read correctly",
          value: (r) => pct(ai(r)?.score),
          show: fmtPct,
          best: "high",
        },
        {
          label: "Combined accuracy",
          hint: "What WorkIt would save",
          value: (r) => pct(r.run.combined.score),
          show: (v, r) => (
            <>
              {fmtPct(v)}
              {r?.run.fallback && <span className="ml-1 text-xs text-bad">parser only</span>}
            </>
          ),
          parser: pct(parser?.score),
        },
        {
          label: "Entries found",
          value: (r) => ai(r)?.score?.entries_found ?? null,
          show: (v, r) => `${v} of ${(r ? ai(r) : parser)?.score?.entries}`,
          best: "high",
          parser: parser?.score?.entries_found,
        },
        {
          label: "Skills found",
          value: (r) => ai(r)?.score?.skills_found ?? null,
          show: (v, r) => `${v} of ${(r ? ai(r) : parser)?.score?.skills}`,
          best: "high",
          parser: parser?.score?.skills_found,
        },
        {
          label: "Extra skills",
          value: (r) => ai(r)?.score?.extra_skills ?? null,
          show: (v) => v,
          best: "low",
          parser: parser?.score?.extra_skills,
        },
        {
          label: "Extra lines",
          value: (r) => ai(r)?.score?.extra_lines ?? null,
          show: (v) => v,
          best: "low",
          parser: parser?.score?.extra_lines,
        },
      ]
    : [
        {
          label: "Entries read",
          value: (r) => ai(r)?.entries.length ?? null,
          show: (v) => v,
          parser: parser?.entries.length,
        },
        {
          label: "Skills read",
          value: (r) => ai(r)?.skills.length ?? null,
          show: (v) => v,
          parser: parser?.skills.length,
        },
      ]
  const scores = [parser?.score, ...cols.map((c) => (c.result ? ai(c.result)?.score : null))]
  const fields = key
    ? [...new Set(scores.flatMap((s) => Object.keys(s?.by_field ?? {})))].sort(
        (a, b) => (parser?.score?.by_field[b]?.[1] ?? 0) - (parser?.score?.by_field[a]?.[1] ?? 0),
      )
    : []
  const share = (f?: [number, number]) => (f?.[1] ? (100 * f[0]) / f[1] : null)
  const cell = "border-r border-b px-2.5 py-1 tabular-nums last:border-r-0"

  const rows = (metrics: Metric[]) =>
    metrics.map((m) => {
      const values = cols.map((c) => (c.result ? m.value(c.result) : null))
      const real = values.filter((v): v is number => v !== null)
      const top =
        m.best && real.length > 1 && new Set(real).size > 1
          ? m.best === "high"
            ? Math.max(...real)
            : Math.min(...real)
          : null
      return (
        <tr key={m.label}>
          <th scope="row" className="border-r border-b px-2.5 py-1 font-normal">
            <span>{m.label}</span>
            {m.hint && <span className="ml-2 text-xs text-muted-foreground">{m.hint}</span>}
          </th>
          {parser && (
            <td className={cn(cell, "bg-muted text-muted-foreground")}>
              {m.parser === undefined || m.parser === null ? "—" : m.show(m.parser)}
            </td>
          )}
          {cols.map((c, i) => (
            <td
              key={c.id}
              className={cn(cell, values[i] !== null && values[i] === top && "font-semibold text-good")}
            >
              {values[i] === null || !c.result ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                m.show(values[i]!, c.result)
              )}
            </td>
          ))}
        </tr>
      )
    })
  const head = (label: string) => (
    <tr>
      <th
        colSpan={cols.length + 1 + (parser ? 1 : 0)}
        className="border-b bg-muted px-2.5 py-1 font-semibold"
      >
        {label}
      </th>
    </tr>
  )

  return (
    <div className="h-full overflow-auto">
      <table
        className="border-separate border-spacing-0 text-left"
        style={{ minWidth: 280 + (cols.length + 1) * 150 }}
      >
        <thead className="sticky top-0 z-10 bg-background">
          <tr className="align-bottom">
            <th className="w-80 border-r border-b px-2.5 py-1.5 text-xs font-normal text-muted-foreground">
              {cols.length > 1 ? "Bold green marks the best value" : "Metric"}
            </th>
            {parser && (
              <th scope="col" className="min-w-36 border-r border-b bg-muted px-2.5 py-1.5 font-semibold">
                Rule-based parser
              </th>
            )}
            {cols.map((c) => (
              <th
                key={c.id}
                scope="col"
                className="min-w-36 border-r border-b px-2.5 py-1.5 font-semibold last:border-r-0"
              >
                {c.model.name}
                <div className="font-normal">
                  {sourceLabel(c.result?.run) && (
                    <div className="text-xs text-miss">{sourceLabel(c.result?.run)}</div>
                  )}
                  {c.state ? (
                    <StatusMark status={c.state.status} />
                  ) : (
                    <span className="text-xs text-muted-foreground">Not in this run</span>
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {head(key ? "Quality" : "Coverage")}
          {cols.length
            ? rows(quality)
            : rows(
                quality
                  .filter((m) => m.parser !== undefined)
                  .map((m) =>
                    m.label === "Combined accuracy" ? { ...m, label: "Parser accuracy", hint: undefined } : m,
                  ),
              )}
          {!!cols.length && head("Speed and usage")}
          {cols.some((c) => c.result && durationOf(c.result).cut) && (
            <tr>
              <td colSpan={cols.length + 2} className="border-b px-2.5 py-1 text-xs text-muted-foreground">
                Timed-out calls are excluded from speed comparisons. Open Trace to see the elapsed wait.
              </td>
            </tr>
          )}
          {!!cols.length && rows(speed)}
          {fields.length > 0 && head(cols.length ? "AI accuracy by field" : "Parser accuracy by field")}
          {fields.map((f) => (
            <tr key={f}>
              <th scope="row" className="border-r border-b px-2.5 py-1 font-normal">
                {FIELD[f] ?? f}
              </th>
              {scores
                .filter((_, i) => parser || i > 0)
                .map((s, i) => {
                  const v = share(s?.by_field[f])
                  return (
                    <td key={i} className={cn(cell, i === 0 && "bg-muted")}>
                      {v === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <span
                            className={cn("w-9 text-right", v < 100 && "font-medium", v < 60 && "text-bad")}
                          >
                            {Math.round(v)}%
                          </span>
                          <span className="text-xs">{s?.by_field[f]?.join("/")}</span>
                          <span className="h-1 w-16 rounded-full bg-accent">
                            <span
                              className={cn(
                                "block h-1 rounded-full",
                                v < 60 ? "bg-bad" : "bg-muted-foreground",
                              )}
                              style={{ width: `${v}%` }}
                            />
                          </span>
                        </span>
                      )}
                    </td>
                  )
                })}
            </tr>
          ))}
        </tbody>
      </table>
      {!data.answer && <p className="p-3 text-xs text-muted-foreground">Accuracy needs an answer key.</p>}
    </div>
  )
}
