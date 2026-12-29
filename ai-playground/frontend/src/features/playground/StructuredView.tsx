import { ChevronDown, ChevronRight, Minus, Plus, X } from "lucide-react"
import { useState } from "react"
import { CELL } from "@/components/lab/bits"
import { type Cell, type FieldRow, type RowGroup, SECTION_LABELS } from "@/lib/compare"
import { SKILL_GROUPS, skillGroup } from "@/lib/skills"
import { cn } from "@/lib/utils"
import { useLab } from "@/store/lab"
import { emptyResults, type Comparison } from "./columns"
import { tableColumns } from "./FieldsView"

const expectedCell = (r: FieldRow): Cell => ({
  status: r.expected === null ? "blank" : "agree",
  value: r.expected,
})

/** One value inside an entry, marked only when something is off. */
function Value({ cell, label, className }: { cell: Cell | undefined; label: string; className?: string }) {
  if (!cell || cell.status === "blank" || cell.status === "none") return null
  if (cell.value === null)
    return (
      <span className="inline-flex items-center gap-0.5 rounded-sm bg-miss-tint px-1 text-xs text-miss">
        <Minus className="size-3" />
        {label}
      </span>
    )
  if (cell.status === "correct" || cell.status === "agree")
    return <span className={className}>{cell.value}</span>
  const Icon = cell.status === "extra" ? Plus : cell.status === "incorrect" ? X : null
  const { tint, text, label: status } = CELL[cell.status]
  return (
    <span className={cn("rounded-sm px-1", tint, className)} title={`${label}: ${status.toLowerCase()}`}>
      {Icon ? (
        <Icon className={cn("mr-0.5 inline size-3", text)} aria-label={status} />
      ) : (
        <b className={cn("mr-1 text-xs", text)}>{cell.variant}</b>
      )}
      {cell.value}
    </span>
  )
}

function Entry({ group, get, diffOnly }: { group: RowGroup; get: (r: FieldRow) => Cell; diffOnly: boolean }) {
  const one = (f: string) => {
    const r = group.rows.find((x) => x.field === f)
    return r ? <Value cell={get(r)} label={r.label} /> : null
  }
  const has = (f: string) => {
    const r = group.rows.find((x) => x.field === f)
    const c = r && get(r)
    return !!c && c.status !== "blank" && c.status !== "none"
  }
  const list = (f: string) =>
    group.rows
      .filter((r) => r.field === f && (!diffOnly || r.different))
      .map((r) => ({ r, c: get(r) }))
      .filter(({ c }) => c.status !== "blank" && c.status !== "none")
  const cells = group.rows.map(get)
  if (cells.every((c) => c.status === "none")) return null
  if (cells.every((c) => c.value === null))
    return (
      <p className="text-xs text-miss italic">
        {cells.some((c) => c.status === "missing") ? "Entry not found" : ""}
      </p>
    )
  const line = (...fields: string[]) => {
    const shown = fields.filter(has)
    return shown.length ? (
      <div className="flex flex-wrap gap-x-2 gap-y-0.5">
        {shown.map((f) => (
          <span key={f}>
            {f === "gpa" && group.rows.some((r) => r.field === "gpa" && get(r).value !== null) && (
              <span className="text-muted-foreground">GPA </span>
            )}
            {one(f)}
          </span>
        ))}
      </div>
    ) : null
  }
  const sectionRow = group.rows.find((r) => r.field === "section")
  return (
    <div className="space-y-0.5">
      <div className="font-medium">{one("title")}</div>
      {line("organization", "issuer", "location")}
      {line("link")}
      {line("degree", "field_of_study", "gpa")}
      {(has("start") || has("end") || has("date")) && (
        <div className="flex flex-wrap items-center gap-x-1 text-muted-foreground">
          {one("start")}
          {has("start") && has("end") && <span>to</span>}
          {one("end")}
          {one("date")}
        </div>
      )}
      {sectionRow?.different && <div className="text-xs">Filed under {one("section")}</div>}
      {(["coursework", "tools"] as const).map(
        (f) =>
          list(f).length > 0 && (
            <div key={f} className="flex flex-wrap gap-x-1.5 gap-y-0.5 text-xs">
              <span className="text-muted-foreground">{f === "tools" ? "Technologies" : "Coursework"}</span>
              {list(f).map(({ r, c }) => (
                <Value key={r.id} cell={c} label={r.expected ?? r.label} />
              ))}
            </div>
          ),
      )}
      {list("bullets").length > 0 && (
        <ul className="space-y-0.5 pt-0.5">
          {list("bullets").map(({ r, c }) => (
            <li
              key={r.id}
              className="relative pl-3 before:absolute before:left-0.5 before:text-muted-foreground before:content-['•']"
            >
              <Value cell={c} label={`Missing: ${r.expected}`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Skills({
  group,
  get,
  diffOnly,
}: {
  group: RowGroup
  get: (r: FieldRow) => Cell
  diffOnly: boolean
}) {
  const rows = group.rows
    .filter((r) => !diffOnly || r.different)
    .map((r) => ({ r, c: get(r) }))
    .filter(({ c }) => c.status !== "blank" && c.status !== "none")
  return (
    <div className="space-y-1">
      {SKILL_GROUPS.map((name) => {
        const mine = rows.filter(
          ({ r, c }) =>
            skillGroup(r.expected ?? c.value ?? r.cells.find((x) => x.value)?.value ?? "") === name,
        )
        return (
          mine.length > 0 && (
            <div key={name}>
              <div className="text-xs text-muted-foreground">{name}</div>
              <div className="flex flex-wrap gap-x-1.5 gap-y-0.5">
                {mine.map(({ r, c }) => (
                  <Value
                    key={r.id}
                    cell={c}
                    label={r.expected ?? r.cells.find((x) => x.value)?.value ?? "Skill"}
                  />
                ))}
              </div>
            </div>
          )
        )
      })}
    </div>
  )
}

export function StructuredView({ data, groups }: { data: Comparison; groups: RowGroup[] }) {
  const diffOnly = useLab((s) => s.diffOnly)
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const columns = tableColumns(data)
  const visible = diffOnly ? groups.filter((g) => g.rows.some((r) => r.different)) : groups
  const sections = [...new Set(visible.map((g) => g.section))]
  const cols = columns.length + (data.answer ? 1 : 0)
  return (
    <div className="h-full overflow-auto">
      <table
        className="w-full table-fixed border-separate border-spacing-0 text-left"
        style={{ minWidth: cols * 210 }}
      >
        <thead>
          <tr className="align-top">
            {data.answer && (
              <th
                scope="col"
                className="sticky top-0 z-20 border-r border-b bg-muted p-2 text-xs font-normal"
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
          </tr>
        </thead>
        {sections.map((s) => {
          const open = !closed.has(s)
          return (
            <tbody key={s}>
              <tr>
                <th colSpan={cols} className="border-b bg-muted p-0">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() =>
                      setClosed((c) => {
                        const n = new Set(c)
                        if (!n.delete(s)) n.add(s)
                        return n
                      })
                    }
                    className="flex w-full items-center gap-1 px-1.5 py-1 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                    {SECTION_LABELS[s]}
                    {s === "skills" && (
                      <span className="text-xs font-normal text-muted-foreground">Grouped for display</span>
                    )}
                  </button>
                </th>
              </tr>
              {open &&
                visible
                  .filter((g) => g.section === s)
                  .map((g) => {
                    const Body = g.section === "skills" ? Skills : Entry
                    return (
                      <tr key={g.id} className="align-top">
                        {data.answer && (
                          <td className="border-r border-b bg-muted p-2">
                            <Body group={g} get={expectedCell} diffOnly={diffOnly} />
                          </td>
                        )}
                        {columns.map((c, i) => (
                          <td
                            key={c.id}
                            className={cn(
                              "border-r border-b p-2 last:border-r-0",
                              c.hatch && "hatch",
                              c.dim && "opacity-55",
                            )}
                          >
                            {c.busy && !c.dim ? (
                              <span className="block h-2 w-1/2 animate-pulse rounded-full bg-accent" />
                            ) : (
                              <Body group={g} get={(r) => r.cells[i]} diffOnly={diffOnly} />
                            )}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
            </tbody>
          )
        })}
      </table>
      {!visible.length && (
        <p className="p-6 text-muted-foreground">
          {data.groups.length && data.columns.some((c) => c.reading)
            ? "Every reading here matches."
            : emptyResults(data)}
        </p>
      )}
    </div>
  )
}
