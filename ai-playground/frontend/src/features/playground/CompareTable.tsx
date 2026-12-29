import { sourceQuery } from "@/lib/source"
import { ChevronDown, ChevronRight } from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { CELL, Count } from "@/components/lab/bits"
import { type Cell, type FieldRow, type RowGroup, SECTION_LABELS, tally } from "@/lib/compare"
import { words } from "@/lib/score"
import { cn } from "@/lib/utils"
import { useLab } from "@/store/lab"

export interface TableColumn {
  id: string
  header: ReactNode
  hatch?: boolean
  dim?: boolean
  busy?: boolean
  modelId: string | null
  /** One step of a single model, so a picked cell is not marked by model */ stage?: boolean
}

/** The words of a wrong value that the answer key does not have, underlined. */
function Diffed({ value, expected }: { value: string; expected: string | null }) {
  if (!expected) return <>{value}</>
  const known = words(expected)
  return (
    <>
      {value.split(/(\s+)/).map((w, i) =>
        w.trim() && ![...words(w)].every((x) => known.has(x)) ? (
          <span key={i} className="underline decoration-bad decoration-2 underline-offset-2">
            {w}
          </span>
        ) : (
          w
        ),
      )}
    </>
  )
}

export function CellValue({
  cell,
  expected,
  clamp,
}: {
  cell: Cell
  expected: string | null
  clamp?: boolean
}) {
  if (cell.status === "none") return null
  if (cell.status === "blank")
    return (
      <span className="text-muted-foreground" aria-label="Empty, as expected">
        –
      </span>
    )
  const { icon: Icon, text, label } = CELL[cell.status]
  return (
    <span className="flex items-start gap-1.5">
      {cell.variant ? (
        <span
          className="mt-px w-3.5 shrink-0 rounded-[3px] bg-extra text-center text-[10px] leading-4 font-semibold text-background"
          aria-label={`Version ${cell.variant}`}
        >
          {cell.variant}
        </span>
      ) : (
        <Icon
          className={cn("mt-[3px] size-3 shrink-0", text, cell.status === "correct" && "opacity-60")}
          aria-label={label}
        />
      )}
      <span
        className={cn(
          "min-w-0 break-words",
          clamp && "line-clamp-2",
          cell.value === null && cn("italic", text),
        )}
      >
        {cell.value === null ? (
          cell.status === "missing" ? (
            "Missing"
          ) : (
            "Nothing read"
          )
        ) : cell.status === "incorrect" ? (
          <Diffed value={cell.value} expected={expected} />
        ) : (
          cell.value
        )}
      </span>
    </span>
  )
}

const quiet = (r: FieldRow) =>
  r.expected === null && r.cells.every((c) => c.status === "blank" || c.status === "none")
/** The section row says something only when some reading filed the entry elsewhere. */
export const worthARow = (r: FieldRow) =>
  r.cells.some((c) => c.before !== undefined) ||
  (!quiet(r) &&
    (r.field !== "section" || r.cells.some((c) => c.status === "incorrect" || c.status === "differs")))

const LISTED: Record<string, string> = { coursework: "Coursework", tools: "Technologies", skill: "Skills" }

/** Short list items every column agrees on share one row, so the ones that differ stand out. */
function gather(rows: FieldRow[]): (FieldRow | { same: string; rows: FieldRow[] })[] {
  const out: ReturnType<typeof gather> = []
  for (const r of rows) {
    if (!(r.field in LISTED) || r.different) {
      out.push(r)
      continue
    }
    const open = out.find((x): x is { same: string; rows: FieldRow[] } => "same" in x && x.same === r.field)
    if (open) open.rows.push(r)
    else out.push({ same: r.field, rows: [r] })
  }
  return out
}

export function CompareTable({
  groups,
  columns,
  hasKey,
  note,
  noteHeader,
  empty,
}: {
  groups: RowGroup[]
  columns: TableColumn[]
  hasKey: boolean
  note?: (row: FieldRow) => ReactNode
  noteHeader?: string
  empty: ReactNode
}) {
  const { focus, set, diffOnly } = useLab()
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const box = useRef<HTMLDivElement>(null)
  const shown = groups
    .map((g) => ({
      g,
      rows: g.rows.filter((r) => worthARow(r) && (!diffOnly || r.different)),
    }))
    .filter((x) => x.rows.length)

  useEffect(() => {
    if (!focus) return
    setClosed((c) => (c.has(focus.groupId) ? new Set([...c].filter((x) => x !== focus.groupId)) : c))
    const panel = box.current
    const header = panel?.querySelector("thead")
    if (!panel || !header) return
    // Sticky headers vary in height as replies arrive and text wraps.
    // Keep the active field below them even when opening the inspector resizes the table.
    const reveal = () => {
      const row = panel.querySelector(`[data-row="${CSS.escape(focus.rowId)}"]`)
      if (!row || panel.clientHeight <= header.offsetHeight) return
      const bounds = panel.getBoundingClientRect()
      const top = bounds.top + header.offsetHeight
      const rect = row.getBoundingClientRect()
      if (rect.top < top || rect.height >= panel.clientHeight - header.offsetHeight)
        panel.scrollTop += rect.top - top
      else if (rect.bottom > bounds.top + panel.clientHeight)
        panel.scrollTop += rect.bottom - bounds.top - panel.clientHeight
      const selected = row.querySelector("[data-selected]")
      if (selected) {
        const left = row.querySelector("[data-fixed]")!.getBoundingClientRect().right
        const cell = selected.getBoundingClientRect()
        if (cell.left < left) panel.scrollLeft += cell.left - left
        else if (cell.right > bounds.left + panel.clientWidth)
          panel.scrollLeft += cell.right - bounds.left - panel.clientWidth
      }
    }
    let next = requestAnimationFrame(reveal)
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(next)
      next = requestAnimationFrame(reveal)
    })
    observer.observe(panel)
    observer.observe(header)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(next)
    }
  }, [focus])

  const pick = (g: RowGroup, r: FieldRow, column: number | null) => {
    const cell = column === null ? null : r.cells[column]
    const find = sourceQuery(r, cell)
    set({
      focus: {
        rowId: r.id,
        groupId: g.id,
        modelId: column === null ? (columns[0]?.stage ? columns[0].modelId : null) : columns[column].modelId,
        stage: columns[0]?.stage,
        find,
      },
      inspectorOpen: true,
      inspectorTab: "field",
    })
  }

  return (
    <div ref={box} className="h-full overflow-auto">
      <table
        className="w-full table-fixed border-separate border-spacing-0 text-left"
        style={{
          minWidth: 112 + (hasKey ? 150 : 0) + columns.length * (note ? 136 : 168) + (note ? 200 : 0),
        }}
      >
        <colgroup>
          <col style={{ width: 112 }} />
          {hasKey && <col />}
          {columns.map((c) => (
            <col key={c.id} />
          ))}
          {note && <col style={{ width: 200 }} />}
        </colgroup>
        <thead>
          <tr className="align-top">
            <th
              scope="col"
              className="sticky top-0 left-0 z-30 border-r border-b bg-background p-2 text-xs font-normal text-muted-foreground"
            >
              Field
            </th>
            {hasKey && (
              <th
                scope="col"
                className="sticky top-0 left-28 z-30 border-r border-b bg-muted p-2 text-xs font-normal"
              >
                <div className="text-sm font-semibold">Expected</div>
                <div className="text-muted-foreground">Answer key</div>
              </th>
            )}
            {columns.map((c) => (
              <th
                key={c.id}
                scope="col"
                className="sticky top-0 z-20 border-r border-b bg-background p-0 last:border-r-0"
              >
                {c.header}
              </th>
            ))}
            {note && (
              <th
                scope="col"
                className="sticky top-0 z-20 border-b bg-background p-2 text-xs font-normal text-muted-foreground"
              >
                {noteHeader}
              </th>
            )}
          </tr>
        </thead>
        {shown.map(({ g, rows }) => {
          const open = !closed.has(g.id)
          return (
            <tbody key={g.id}>
              <tr className="bg-muted">
                <th
                  scope="colgroup"
                  colSpan={hasKey ? 2 : columns.length + 1}
                  className="sticky left-0 z-10 border-r border-b bg-muted p-0 font-normal"
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() =>
                      setClosed((c) => {
                        const n = new Set(c)
                        if (!n.delete(g.id)) n.add(g.id)
                        return n
                      })
                    }
                    className="flex w-full items-center gap-1 px-1.5 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    {open ? (
                      <ChevronDown className="size-3.5 shrink-0" />
                    ) : (
                      <ChevronRight className="size-3.5 shrink-0" />
                    )}
                    <span
                      className="min-w-0 truncate"
                      title={`${g.title}${g.subtitle ? `, ${g.subtitle}` : ""}`}
                    >
                      <span className="font-medium">{g.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {" "}
                        {g.section === "skills" ? g.subtitle : SECTION_LABELS[g.section]}
                      </span>
                    </span>
                  </button>
                </th>
                {hasKey &&
                  columns.map((c, i) => {
                    const t = tally([g], i)
                    return (
                      <td key={c.id} className="border-r border-b px-2 py-1 text-xs last:border-r-0">
                        <span className="flex gap-2">
                          {t.missing > 0 && <Count status="missing" n={t.missing} label="" />}
                          {t.incorrect > 0 && <Count status="incorrect" n={t.incorrect} label="" />}
                          {t.extra > 0 && <Count status="extra" n={t.extra} label="" />}
                        </span>
                      </td>
                    )
                  })}
                {note && <td className="border-b" />}
              </tr>
              {open &&
                gather(rows).map((r) => {
                  if ("same" in r) {
                    const text = r.rows
                      .map((x) => x.expected ?? x.cells.find((c) => c.value)?.value)
                      .join(", ")
                    return (
                      <tr key={r.same} className="align-top">
                        <th
                          scope="row"
                          className="sticky left-0 z-10 border-r border-b bg-background px-2 py-1 text-xs font-normal text-muted-foreground"
                        >
                          {LISTED[r.same]}
                        </th>
                        {hasKey && (
                          <td className="sticky left-28 z-10 border-r border-b bg-muted px-2 py-1">{text}</td>
                        )}
                        {columns.map((c, i) => {
                          const cell = r.rows[0].cells[i]
                          return (
                            <td
                              key={c.id}
                              className={cn(
                                "border-r border-b px-2 py-1 last:border-r-0",
                                c.hatch && "hatch",
                                c.busy && cell.status === "none" && "bg-muted",
                                c.dim && "opacity-55",
                              )}
                            >
                              {cell.status !== "none" && (
                                <CellValue
                                  cell={{
                                    ...cell,
                                    value: hasKey
                                      ? r.rows.length === 1
                                        ? cell.value
                                        : `All ${r.rows.length}`
                                      : text,
                                  }}
                                  expected={null}
                                />
                              )}
                            </td>
                          )
                        })}
                        {note && <td className="border-b" />}
                      </tr>
                    )
                  }
                  const active = focus?.rowId === r.id
                  return (
                    <tr
                      key={r.id}
                      data-row={r.id}
                      aria-current={active || undefined}
                      className={cn("group align-top", active && "[&>*]:border-b-primary")}
                    >
                      <th
                        scope="row"
                        data-fixed={!hasKey || undefined}
                        className={cn(
                          "sticky left-0 z-10 border-r border-b bg-background p-0 text-xs font-normal text-muted-foreground",
                          active && "bg-brand-tint text-foreground",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => pick(g, r, null)}
                          className="block w-full px-2 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        >
                          {r.label}
                        </button>
                      </th>
                      {hasKey && (
                        <td data-fixed className="sticky left-28 z-10 border-r border-b bg-muted p-0">
                          <button
                            type="button"
                            onClick={() => pick(g, r, null)}
                            className="block w-full px-2 py-1 text-left outline-none hover:bg-foreground/4 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          >
                            <span className={cn("block break-words", r.long && !active && "line-clamp-2")}>
                              {r.expected ?? (
                                <span className="text-xs text-muted-foreground">Not in the answer key</span>
                              )}
                            </span>
                          </button>
                        </td>
                      )}
                      {r.cells.map((cell, i) => {
                        const c = columns[i]
                        const before = cell.before
                        const tint = cell.status in CELL ? CELL[cell.status as keyof typeof CELL].tint : ""
                        if (cell.status === "none")
                          return (
                            <td
                              key={c.id}
                              className={cn(
                                "border-r border-b last:border-r-0",
                                c.hatch && "hatch",
                                c.busy && "bg-muted",
                              )}
                            >
                              {c.busy && (
                                <span className="mx-2 my-2 block h-2 w-2/3 animate-pulse rounded-full bg-accent" />
                              )}
                            </td>
                          )
                        return (
                          <td
                            key={c.id}
                            data-selected={
                              (active && !c.stage && !!focus?.modelId && focus.modelId === c.modelId) ||
                              undefined
                            }
                            className={cn(
                              "border-r border-b p-0 last:border-r-0",
                              tint,
                              c.hatch && "hatch",
                              c.dim && "opacity-55",
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => pick(g, r, i)}
                              className={cn(
                                "block w-full px-2 py-1 text-left outline-none hover:bg-foreground/4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                                active &&
                                  !c.stage &&
                                  focus?.modelId &&
                                  focus.modelId === c.modelId &&
                                  "ring-2 ring-primary ring-inset",
                              )}
                            >
                              <CellValue cell={cell} expected={r.expected} clamp={r.long && !active} />
                              {before !== undefined && (
                                <span className="mt-0.5 block text-xs text-brand-ink">
                                  Was {before || "missing"}
                                </span>
                              )}
                            </button>
                          </td>
                        )
                      })}
                      {note && (
                        <td className="border-b px-2 py-1 text-xs text-muted-foreground">{note(r)}</td>
                      )}
                    </tr>
                  )
                })}
            </tbody>
          )
        })}
      </table>
      {!shown.length && <div className="p-6 text-muted-foreground">{empty}</div>}
    </div>
  )
}
