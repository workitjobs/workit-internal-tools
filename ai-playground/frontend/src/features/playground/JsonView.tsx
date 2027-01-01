import { Copy, Download, FoldVertical, Search, UnfoldVertical } from "lucide-react"
import { type ReactNode, useMemo, useRef, useState } from "react"
import { StatusMark, copyText, downloadJson } from "@/components/lab/bits"
import { JsonTree, countMatches, withoutEmpty } from "@/components/lab/JsonTree"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { sourceLabel } from "@/lib/outcome"
import type { Comparison } from "./columns"

export interface JsonColumn {
  id: string
  title: string
  note?: ReactNode
  value: unknown | null
  empty: ReactNode
  hatch?: boolean
}

export function JsonColumns({ columns, file }: { columns: JsonColumn[]; file: string }) {
  const [query, setQuery] = useState("")
  const [sync, setSync] = useState(true)
  const [empties, setEmpties] = useState(false)
  const [fold, setFold] = useState<{ depth: number } | undefined>()
  const panes = useRef(new Map<string, HTMLDivElement>())
  const leader = useRef<string | null>(null)
  const shown = useMemo(
    () =>
      columns.map((c) => ({ ...c, value: c.value === null || empties ? c.value : withoutEmpty(c.value) })),
    [columns, empties],
  )
  const onScroll = (id: string) => {
    if (!sync || leader.current !== id) return
    const from = panes.current.get(id)!
    panes.current.forEach((el, k) => k !== id && el.scrollTo({ top: from.scrollTop, left: from.scrollLeft }))
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b px-2.5 py-1 text-xs">
        <div className="relative w-56">
          <Search className="absolute top-1.5 left-2 size-3.5 text-muted-foreground" />
          <Input
            aria-label="Search JSON"
            placeholder="Search keys and values"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-7 pl-7 text-xs shadow-none md:text-xs"
          />
        </div>
        <Button variant="ghost" size="xs" onClick={() => setFold({ depth: 2 })}>
          <FoldVertical />
          Collapse
        </Button>
        <Button variant="ghost" size="xs" onClick={() => setFold({ depth: 99 })}>
          <UnfoldVertical />
          Expand
        </Button>
        <label className="ml-auto flex cursor-pointer items-center gap-1.5">
          <Switch size="sm" checked={empties} onCheckedChange={setEmpties} />
          Empty fields
        </label>
        <label className="flex cursor-pointer items-center gap-1.5">
          <Switch size="sm" checked={sync} onCheckedChange={setSync} />
          Scroll together
        </label>
      </div>
      <div className="flex min-h-0 flex-1 overflow-x-auto">
        {shown.map((c) => (
          <div key={c.id} className="flex min-w-60 flex-1 flex-col border-r last:border-r-0">
            <div className="flex h-9 shrink-0 items-center gap-1.5 border-b px-2">
              <span className="truncate font-medium">{c.title}</span>
              {c.note && <span className="truncate text-xs text-muted-foreground">{c.note}</span>}
              {query && c.value !== null && (
                <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {countMatches(c.value, query)} found
                </span>
              )}
              {c.value !== null && (
                <span className="ml-auto flex">
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Copy ${c.title} JSON`}
                    title="Copy JSON"
                    onClick={() => copyText(JSON.stringify(c.value, null, 2), `${c.title} JSON`)}
                  >
                    <Copy />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Download ${c.title} JSON`}
                    title="Download JSON"
                    onClick={() => downloadJson(c.value, `${file}-${c.id}.json`)}
                  >
                    <Download />
                  </Button>
                </span>
              )}
            </div>
            <div
              ref={(el) => {
                if (el) panes.current.set(c.id, el)
                else panes.current.delete(c.id)
              }}
              onPointerEnter={() => (leader.current = c.id)}
              onFocusCapture={() => (leader.current = c.id)}
              onScroll={() => onScroll(c.id)}
              className={cn("min-h-0 flex-1 overflow-auto", c.hatch && "hatch")}
            >
              {c.value === null ? (
                <div className="p-3 text-xs">{c.empty}</div>
              ) : (
                <JsonTree value={c.value} query={query} collapsedTo={fold} />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function JsonView({ data }: { data: Comparison }) {
  const columns: JsonColumn[] = data.columns.map((c) => {
    const value = c.reading && { entries: c.reading.entries, skills: c.reading.skills }
    if (c.kind === "parser")
      return {
        id: "parser",
        title: "Rule-based parser",
        value,
        empty: data.experiment?.finished ? "No parser response" : <StatusMark status="running" />,
      }
    return {
      id: c.id,
      title: c.model.name,
      value,
      hatch: c.fallback,
      note: [c.stale ? "Previous result" : "", sourceLabel(c.shown?.run)].filter(Boolean).join(" · "),
      empty: c.fallback ? (
        "No AI reading. The model gave nothing WorkIt could use."
      ) : c.state ? (
        <StatusMark status={c.state.status} />
      ) : (
        "Not in this run."
      ),
    }
  })
  if (data.answer)
    columns.unshift({
      id: "expected",
      title: "Expected",
      note: "Answer key format",
      value: { entries: data.answer.entries, skills: data.answer.skills },
      empty: null,
    })
  return <JsonColumns columns={columns} file={data.experiment!.source.file.replace(/\.\w+$/, "")} />
}
