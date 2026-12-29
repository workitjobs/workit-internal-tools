import { displayedPrompt } from "@/lib/prompts"
import { ListChecks, EyeOff, ListTree, MessageSquareText, MoreHorizontal, RotateCw } from "lucide-react"
import { useEffect, useState } from "react"
import { Count, StatusMark, Tip } from "@/components/lab/bits"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { type RowGroup, tally } from "@/lib/compare"
import { blankPrompt } from "@/lib/config"
import { fmtCost, fmtDelta, fmtInt, fmtPct, fmtSeconds, pct } from "@/lib/format"
import { answeredBy, durationOf, failureText, tokensOf } from "@/lib/outcome"
import { cn } from "@/lib/utils"
import { useLab, useCurrent } from "@/store/lab"
import type { ReadingMode } from "@/types/lab"
import type { AnswerKey } from "@/types/wire"
import { type Column, type Comparison, type ModelColumn, readingOf } from "./columns"

const MODE_LABEL: Record<ReadingMode, string> = { ai: "AI", combined: "combined", rules: "rule-based" }

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(t)
  }, [])
  return <span className="tabular-nums">{((now - since) / 1000).toFixed(1)}s</span>
}

export function ColumnHeader({ column, index, data }: { column: Column; index: number; data: Comparison }) {
  const mode = useLab((s) => s.mode)
  if (column.kind === "parser")
    return <ParserHeader reading={column.reading} groups={data.groups} index={index} answer={data.answer} />
  return <ModelHeader c={column} index={index} data={data} mode={mode} />
}

function Tallies({ groups, index, answer }: { groups: RowGroup[]; index: number; answer: AnswerKey | null }) {
  const fields = tally(
    groups.filter((g) => g.section !== "skills"),
    index,
  )
  const skills = tally(
    groups.filter((g) => g.section === "skills"),
    index,
  )
  if (!answer) return <Count status="differs" n={fields.differs + skills.differs} label="disagreements" />
  return (
    <span className="flex flex-wrap gap-x-2">
      <Count status="missing" n={fields.missing} label="missing" />
      <Count status="incorrect" n={fields.incorrect} label="wrong" />
      <Count status="extra" n={fields.extra + skills.extra} label="extra" />
      {skills.missing > 0 && (
        <Count status="missing" n={skills.missing} label={skills.missing === 1 ? "skill" : "skills"} />
      )}
    </span>
  )
}

function ParserHeader({
  reading,
  groups,
  index,
  answer,
}: {
  reading: Column["reading"]
  groups: RowGroup[]
  index: number
  answer: AnswerKey | null
}) {
  const current = useCurrent()
  return (
    <div className="space-y-1 p-2 text-xs font-normal">
      <div className="flex items-center justify-between text-sm font-semibold">
        Rule-based parser
        {reading?.score && <Misses misses={reading.score.misses} name="parser" />}
      </div>
      <div className="text-muted-foreground">Same for every model</div>
      {reading ? (
        <>
          {reading.score && (
            <div>
              <span className="text-base font-semibold tabular-nums">{fmtPct(pct(reading.score))}</span>
            </div>
          )}
          <div className="text-muted-foreground">No model call, no cost</div>
          <Tallies groups={groups} index={index} answer={answer} />
        </>
      ) : current?.finished ? (
        <span className="text-bad">{current.parserError ?? "No parser response"}</span>
      ) : (
        <StatusMark status="running" />
      )}
    </div>
  )
}

function ModelHeader({
  c,
  index,
  data,
  mode,
}: {
  c: ModelColumn
  index: number
  data: Comparison
  mode: ReadingMode
}) {
  const { set, runOne, cancel, toggleModel, source, opening, loading, catalogError, config } = useLab()
  const inspect = (inspectorTab: "trace" | "prompt") =>
    set({ inspectorOpen: true, inspectorTab, inspectModel: c.id })
  const status = c.state?.status
  const busy = status === "running" || status === "waiting"
  const noKey = !c.model.configured
  const blocked = noKey || !source || opening || loading || !!catalogError || blankPrompt(config)
  const run = c.shown?.run
  const tokens = run && tokensOf(run)
  const time = c.shown && durationOf(c.shown)
  const by = run && answeredBy(run)
  const failed = c.fallback
  const shown = mode === "rules" ? null : c.reading
  const accuracy = pct(shown?.score)
  const previous = c.stale ? null : data.baseline?.models[c.id]?.result
  const old =
    previous && !previous.run.fallback && previous.run.model === c.model.model
      ? readingOf(previous, mode)
      : null
  const delta = accuracy !== null && old?.score ? accuracy - pct(old.score)! : null
  const other = mode === "ai" ? "combined" : "ai"
  const otherReading = readingOf(c.shown, other)

  return (
    <div className={cn("space-y-1 p-2 text-xs font-normal", c.stale && "opacity-70")}>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold" title={c.model.name}>
            {c.model.name}
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <span className="truncate" title={c.model.model}>
              {c.model.provider}
            </span>
            {shown?.score && <Misses misses={shown.score.misses} name={c.model.name} />}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-xs" className="-mr-1" aria-label={`${c.model.name} actions`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={busy || blocked} onSelect={() => runOne(c.id)}>
              <RotateCw />
              Rerun this model
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => inspect("trace")}>
              <ListTree />
              Execution trace
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => inspect("prompt")}>
              <MessageSquareText />
              Inspect prompt
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toggleModel(c.id)}>
              <EyeOff />
              Remove from comparison
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex flex-wrap items-center gap-x-2" aria-live="polite">
        {status ? (
          <StatusMark status={status} />
        ) : noKey ? (
          <span className="text-miss">No key</span>
        ) : (
          <span className="text-muted-foreground">Not in this run</span>
        )}
        {status === "running" && c.state!.startedAt && <Clock since={c.state!.startedAt} />}
        {run?.cached && <span className="text-extra">Cached reply</span>}
        {failed && (
          <span className="rounded-sm bg-bad-tint px-1 font-medium text-bad">
            {mode === "combined" ? "Showing parser fallback" : "No AI reading"}
          </span>
        )}
        {by && <span className="text-miss">Answered by {by}</span>}
        {c.state && displayedPrompt(c.state) && (
          <span className="text-brand-ink" title={displayedPrompt(c.state) ?? undefined}>
            Edited prompt
          </span>
        )}
        {c.stale && <span className="text-muted-foreground">Showing the previous result</span>}
      </div>

      {!c.state &&
        (noKey ? (
          <p className="text-muted-foreground">Configure this model in WorkIt and restart the lab.</p>
        ) : (
          <Button variant="outline" size="xs" disabled={blocked} onClick={() => runOne(c.id)}>
            <RotateCw />
            Run this model
          </Button>
        ))}
      {busy && (
        <Button size="xs" variant="outline" onClick={() => cancel(c.id)}>
          Cancel
        </Button>
      )}
      {(status === "canceled" || c.state?.error) && (
        <Button disabled={blocked} variant="outline" size="xs" onClick={() => runOne(c.id)}>
          <RotateCw />
          Retry
        </Button>
      )}
      {c.state?.error && <p className="text-bad">{c.state.error}</p>}

      {c.shown && (
        <>
          {(shown?.score || otherReading?.score) && (
            <div className="flex flex-wrap items-baseline gap-x-2">
              {accuracy !== null ? (
                <span
                  className={cn(
                    "text-base font-semibold tabular-nums",
                    c.fallback && "text-muted-foreground",
                  )}
                >
                  {fmtPct(accuracy)}
                </span>
              ) : (
                <span className="text-base font-semibold text-muted-foreground">—</span>
              )}
              {!c.fallback && delta !== null && Math.abs(delta) >= 0.05 && (
                <Tip text={`Was ${fmtPct(pct(old!.score))} in ${data.baseline!.name}`}>
                  <span tabIndex={0} className={cn("tabular-nums", delta > 0 ? "text-good" : "text-bad")}>
                    {fmtDelta(delta)}
                  </span>
                </Tip>
              )}
              {otherReading?.score && (
                <span className="text-muted-foreground tabular-nums">
                  {fmtPct(pct(otherReading.score))} {c.fallback ? "from the parser" : MODE_LABEL[other]}
                </span>
              )}
            </div>
          )}
          <div className="text-muted-foreground tabular-nums">
            {time && !time.cut && !run?.cached && !failed && <span>{fmtSeconds(time.seconds)}</span>}
            {!run?.cached && run?.cost_usd != null && (
              <span title="Estimated from WorkIt’s configured token prices">
                {!failed && " · "}
                {fmtCost(run.cost_usd)}
              </span>
            )}
            {tokens && (
              <span className="block">
                {fmtInt(tokens.input)} in, {fmtInt(tokens.output)} out
              </span>
            )}
          </div>
          {shown && <Tallies groups={data.groups} index={index} answer={data.answer} />}
        </>
      )}

      {failed && c.shown && !c.stale && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Tip text={failureText(c.shown).detail}>
            <span tabIndex={0} className="text-bad">
              {failureText(c.shown).title}
            </span>
          </Tip>
          <span className="flex gap-1">
            <Button
              variant="outline"
              size="xs"
              className="h-5"
              disabled={blocked}
              onClick={() => runOne(c.id)}
            >
              <RotateCw />
              Retry
            </Button>
            <Button variant="ghost" size="xs" className="h-5" onClick={() => inspect("trace")}>
              Trace
            </Button>
          </span>
        </div>
      )}
    </div>
  )
}

function Misses({ misses, name }: { misses: string[]; name: string }) {
  if (!misses.length) return null
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Scorer notes"
          aria-label={`Scorer notes for ${name}`}
          className="inline-flex items-center gap-1 rounded-sm text-xs font-normal hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ListChecks className="size-3.5" />
          {misses.length}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-3">
        <h3 className="mb-2 font-semibold">Scorer notes · {name}</h3>
        <ul className="max-h-64 space-y-1.5 overflow-auto font-mono text-xs break-words">
          {misses.map((miss, i) => (
            <li key={i}>{miss}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
