import { useMemo, useState } from "react"
import { Segmented, StatusMark } from "@/components/lab/bits"
import { compareReadings } from "@/lib/compare"
import { sourceLabel, failureText } from "@/lib/outcome"
import { useLab } from "@/store/lab"
import { modelFor } from "@/lib/models"
import { readingsByStage, stageNote } from "@/lib/stages"
import type { Comparison } from "./columns"
import { CompareTable, type TableColumn } from "./CompareTable"
import { JsonColumns } from "./JsonView"

const STAGES = [
  ["reply", "Model response", "As the model sent it"],
  ["ai", "AI reading", "After the check against the text"],
  ["rules", "Rule-based parser", "Python only, no model"],
  ["combined", "Combined", "What WorkIt would save"],
] as const

export function ResponseView({ data }: { data: Comparison }) {
  const set = useLab((s) => s.set)
  const picked = useLab((s) => s.inspectModel)
  const [as, setAs] = useState<"stages" | "raw">("stages")
  // This view follows one model through every stage, whatever the reading switch says elsewhere
  const selected = useLab((s) => s.selected)
  const all = useMemo(
    () => selected.map((id) => ({ id, state: data.experiment?.models[id] ?? null })),
    [selected, data.experiment],
  )
  const active = all.find((m) => m.id === picked) ?? all[0]
  const shown = active?.state?.result ?? active?.state?.previous ?? null
  const readings = useMemo(() => (shown ? readingsByStage(shown) : null), [shown])
  const groups = useMemo(
    () => (readings ? compareReadings(data.answer, readings) : []),
    [readings, data.answer],
  )
  const models = useLab((s) => s.models)
  const name = (id: string) => modelFor(id, models, data.experiment).name

  if (!active)
    return (
      <p className="p-6 text-muted-foreground">
        This run used only the rule-based parser. Add a model to see its reply.
      </p>
    )
  const columns: TableColumn[] = STAGES.map(([id, title, hint]) => ({
    id,
    modelId: active.id,
    stage: true,
    hatch: !!shown?.run.fallback && id !== "rules",
    header: (
      <div className="p-2 text-xs font-normal">
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-muted-foreground">
          {shown?.run.fallback && id === "combined"
            ? "Parser fallback"
            : shown?.run.fallback && id === "reply" && !shown.run.reply
              ? "No usable reply"
              : hint}
        </div>
      </div>
    ),
  }))
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-2.5 py-1">
        <Segmented
          label="Show"
          value={as}
          onChange={setAs}
          options={[
            { value: "stages", label: "Stage by stage" },
            { value: "raw", label: "Raw replies" },
          ]}
        />
        {as === "stages" && (
          <Segmented
            label="Model"
            value={active.id}
            onChange={(id) => set({ inspectModel: id, focus: null })}
            options={all.map((m) => ({ value: m.id, label: name(m.id) }))}
          />
        )}
        {as === "stages" && active.state?.previous && (
          <span className="text-xs text-muted-foreground">Showing the previous reply</span>
        )}
        {as === "stages" && !shown?.run.fallback && (
          <span className="text-xs text-extra">{sourceLabel(shown?.run)}</span>
        )}
        {as === "stages" && shown?.run.fallback && (
          <span className="truncate text-xs text-bad">
            {failureText(shown).title}. WorkIt used the parser's reading.
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1">
        {as === "raw" ? (
          <JsonColumns
            file={`${data.experiment!.id}-reply`}
            columns={all.map(({ id, state }) => {
              const result = state?.result ?? state?.previous
              return {
                id,
                title: name(id),
                note: [!state?.result && result ? "Previous reply" : "", sourceLabel(result?.run)]
                  .filter(Boolean)
                  .join(" · "),
                value: result?.run.reply ?? null,
                hatch: !!result && !result.run.reply,
                empty: result ? (
                  <>
                    <p className="font-medium text-bad">{failureText(result).title}</p>
                    <p className="mt-1">{failureText(result).detail}</p>
                  </>
                ) : state ? (
                  <StatusMark status={state.status} />
                ) : (
                  "Not in this run."
                ),
              }
            })}
          />
        ) : shown ? (
          <CompareTable
            groups={groups}
            columns={columns}
            hasKey={!!data.answer}
            note={(r) => (shown.run.fallback ? null : stageNote(r, !!data.answer))}
            noteHeader="What happened"
            empty={data.answer ? "No differences in these stages." : "No fields to show across these stages."}
          />
        ) : (
          <p className="p-6 text-muted-foreground">
            {active.state ? <StatusMark status={active.state.status} /> : "This model is not in this run."}
          </p>
        )}
      </div>
    </div>
  )
}
