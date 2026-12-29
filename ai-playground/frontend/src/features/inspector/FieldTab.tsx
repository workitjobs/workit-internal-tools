import { useMemo } from "react"
import { Marked } from "@/components/lab/bits"
import { CellValue } from "@/features/playground/CompareTable"
import { useComparison } from "@/features/playground/columns"
import { readingsByStage, stageNote } from "@/lib/stages"
import { type FieldRow, type RowGroup, SECTION_LABELS, compareReadings } from "@/lib/compare"
import { failureText } from "@/lib/outcome"
import { sourceLines, sourceQuery } from "@/lib/source"
import { cn } from "@/lib/utils"

import { useLab } from "@/store/lab"

/** Keyed rows have stable IDs. Unkeyed readings can list the same entries in a different order. */
function findStageRow(groups: RowGroup[], group: RowGroup, row: FieldRow, keyed: boolean) {
  if (keyed && (group.id.startsWith("k") || row.expected !== null))
    return groups.find((g) => g.id === group.id)?.rows.find((r) => r.id === row.id)
  const entry = groups.find((g) => g.title === group.title && g.section === group.section)
  const candidates = (entry ? [entry] : groups).flatMap((g) => g.rows.filter((r) => r.field === row.field))
  const byValue = candidates.find((r) =>
    r.cells.some((c) => c.value && row.cells.some((x) => x.value === c.value)),
  )
  return byValue ?? (entry && candidates.length === 1 ? candidates[0] : undefined)
}

export function FieldTab() {
  const { focus, source, selected, set } = useLab()
  const data = useComparison()
  const perModel = useMemo(
    () =>
      !focus
        ? []
        : selected.flatMap((id) => {
            const state = data.experiment?.models[id]
            const result = state?.result ?? state?.previous
            if (!result) return []
            return [
              {
                id,
                result,
                stale: !!state?.previous,
                groups: compareReadings(data.answer, readingsByStage(result)),
              },
            ]
          }),
    [!!focus, selected, data.experiment, data.answer],
  )
  const groups = focus?.stage ? perModel.find((m) => m.id === focus.modelId)?.groups : data.groups
  const group = groups?.find((g) => g.id === focus?.groupId)
  const row = group?.rows.find((r) => r.id === focus?.rowId)
  const text = source?.doc.text
  const stages = perModel.map((m) => ({
    ...m,
    row: group && row ? findStageRow(m.groups, group, row, !!data.answer) : undefined,
  }))
  if (!row || !group)
    return (
      <p className="p-3 text-muted-foreground">
        Select a field to see the source line and how its value changed during extraction.
      </p>
    )
  const parser = data.columns.findIndex((c) => c.kind === "parser")
  const find = focus?.find ?? sourceQuery(row)
  const lines = text && find ? sourceLines(text, find) : []
  return (
    <div className="space-y-4 p-3">
      <div>
        <h2 className="text-sm font-semibold">{row.label}</h2>
        <p className="text-xs text-muted-foreground">
          {group.section === "skills"
            ? "Skills"
            : `${group.title}, ${SECTION_LABELS[group.section].toLowerCase()}`}
        </p>
      </div>
      {data.answer && (
        <div>
          <h3 className="text-xs text-muted-foreground">Expected</h3>
          <p>{row.expected ?? "No value in the answer key"}</p>
        </div>
      )}
      <div>
        <h3 className="text-xs text-muted-foreground">In the resume</h3>
        {lines.length ? (
          lines.map((l, i) => (
            <p key={i} className="mt-1 rounded-sm bg-muted px-2 py-1 font-mono text-xs break-words">
              <Marked text={l.line} find={l.exact ? find : null} />
            </p>
          ))
        ) : (
          <p>{text ? "No line holds this value." : "The document is not open."}</p>
        )}
        {lines.length > 0 && !lines[0].exact && (
          <p className="mt-1 text-xs text-muted-foreground">
            Closest line. The value is written differently.
          </p>
        )}
      </div>
      <div>
        {stages.length ? (
          <h3 className="mb-1 text-xs text-muted-foreground">Each model, stage by stage</h3>
        ) : (
          parser !== -1 && (
            <>
              <h3 className="mb-1 text-xs text-muted-foreground">Rule-based parser</h3>
              <CellValue cell={row.cells[parser]} expected={row.expected} />
            </>
          )
        )}
        {stages.map(({ id, result, stale, row: r }) => {
          const note = !result.run.fallback && r && stageNote(r, !!data.answer)
          return (
            <div
              key={id}
              className={cn("border-t py-2", focus?.modelId === id && "-mx-3 bg-brand-tint px-3")}
            >
              <button
                type="button"
                className="font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => set({ view: "response", inspectModel: id })}
              >
                {data.experiment?.models[id]?.model.name ?? id}
              </button>
              {stale && <p className="text-xs text-muted-foreground">Previous result</p>}
              {result.run.fallback ? (
                <p className="text-xs text-bad">
                  {failureText(result).title}. The combined reading is the parser's.
                </p>
              ) : !r ? (
                <p className="text-xs text-muted-foreground">Nothing here at any stage.</p>
              ) : null}
              {r && (
                <dl className="mt-1 grid grid-cols-[64px_1fr] gap-x-2 gap-y-0.5">
                  {(["Reply", "AI", "Parser", "Combined"] as const).map(
                    (label, i) =>
                      r.cells[i].status !== "none" && (
                        <div key={label} className="contents">
                          <dt className="text-xs text-muted-foreground">{label}</dt>
                          <dd className="min-w-0">
                            <CellValue cell={r.cells[i]} expected={r.expected} />
                          </dd>
                        </div>
                      ),
                  )}
                </dl>
              )}
              {note && <p className="mt-1 text-xs text-foreground">{note}.</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
