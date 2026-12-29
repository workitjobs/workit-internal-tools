import { ChevronDown, ChevronRight } from "lucide-react"
import { useMemo, useState } from "react"
import { cn } from "@/lib/utils"

interface Line {
  path: string
  depth: number
  key: string | null
  text: string
  kind: "open" | "close" | "string" | "number" | "word"
  comma: boolean
  count?: number
}

function flatten(
  value: unknown,
  path = "$",
  key: string | null = null,
  depth = 0,
  comma = false,
  out: Line[] = [],
): Line[] {
  if (value && typeof value === "object") {
    const list = Array.isArray(value)
    const entries = Object.entries(value)
    if (!entries.length) out.push({ path, depth, key, text: list ? "[]" : "{}", kind: "word", comma })
    else {
      out.push({ path, depth, key, text: list ? "[" : "{", kind: "open", comma, count: entries.length })
      entries.forEach(([k, v], i) =>
        flatten(v, `${path}.${k}`, list ? null : k, depth + 1, i < entries.length - 1, out),
      )
      out.push({ path, depth, key: null, text: list ? "]" : "}", kind: "close", comma })
    }
  } else
    out.push({
      path,
      depth,
      key,
      text: JSON.stringify(value) ?? "null",
      kind: typeof value === "string" ? "string" : typeof value === "number" ? "number" : "word",
      comma,
    })
  return out
}

/** Drops nulls and empty lists, which most of an entry's fields are. */
export function withoutEmpty(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutEmpty)
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length))
        .map(([k, v]) => [k, withoutEmpty(v)]),
    )
  return value
}

const has = (l: Line, q: string) => `${l.key ?? ""} ${l.text}`.toLowerCase().includes(q)
export const countMatches = (value: unknown, q: string) =>
  q ? flatten(value).filter((l) => has(l, q.toLowerCase())).length : 0

export function JsonTree({
  value,
  query = "",
  collapsedTo,
}: {
  value: unknown
  query?: string
  /** Fold everything deeper than this; a new object resets the folds */ collapsedTo?: { depth: number }
}) {
  const lines = useMemo(() => flatten(value), [value])
  const [state, setState] = useState<{ from: unknown; folded: Set<string> }>({
    from: undefined,
    folded: new Set(),
  })
  const initial = useMemo(
    () =>
      new Set(
        collapsedTo
          ? lines.filter((l) => l.kind === "open" && l.depth >= collapsedTo.depth).map((l) => l.path)
          : [],
      ),
    [lines, collapsedTo],
  )
  const folded = state.from === initial ? state.folded : initial
  const q = query.trim().toLowerCase()
  const rows: React.ReactNode[] = []
  let skip: string | null = null
  lines.forEach((l, i) => {
    if (skip) {
      if (l.kind === "close" && l.path === skip) skip = null
      return
    }
    // A search opens every fold, so no match hides
    const shut = !q && l.kind === "open" && folded.has(l.path)
    if (shut) skip = l.path
    rows.push(
      <div
        key={i}
        className={cn("flex min-w-max pr-3 whitespace-pre", q && has(l, q) && "bg-mark/60")}
        style={{ paddingLeft: l.depth * 14 + 4 }}
      >
        <span className="w-4 shrink-0">
          {l.kind === "open" && !q && (
            <button
              type="button"
              aria-label={shut ? "Expand" : "Collapse"}
              className="text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                const n = new Set(folded)
                if (!n.delete(l.path)) n.add(l.path)
                setState({ from: initial, folded: n })
              }}
            >
              {shut ? <ChevronRight className="size-3" /> : <ChevronDown className="size-3" />}
            </button>
          )}
        </span>
        {l.key !== null && (
          <span className="text-brand-ink">
            "{l.key}"<span className="text-muted-foreground">: </span>
          </span>
        )}
        <span
          className={cn(
            l.kind === "string"
              ? "text-good"
              : l.kind === "number"
                ? "text-extra"
                : l.kind === "word"
                  ? "text-miss"
                  : "text-muted-foreground",
          )}
        >
          {l.text}
        </span>
        {shut && (
          <span className="text-muted-foreground">
            {" "}
            {l.count} {l.text === "[" ? "]" : "}"}
          </span>
        )}
        {l.comma && l.kind !== "open" && <span className="text-muted-foreground">,</span>}
      </div>,
    )
  })
  return <div className="py-1.5 font-mono text-xs leading-[1.45rem]">{rows}</div>
}
