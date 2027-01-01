import { FileText, KeyRound, Play } from "lucide-react"
import { useState } from "react"
import { PageHead, TD, TH } from "@/components/lab/Page"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { blankPrompt, changedSettings } from "@/lib/config"
import { fmtPct, fmtSize, plural } from "@/lib/format"
import { cn } from "@/lib/utils"
import { useLastScores } from "@/features/playground/CasePicker"
import { useEvaluations } from "@/store/evaluations"
import { useLab } from "@/store/lab"

const flip = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id]

export default function Datasets() {
  const { models, cases, documents, tests, config, pickCase, refresh, loading, go } = useLab()
  const { evaluations, start, pending } = useEvaluations()
  const [picked, setPicked] = useState<string[]>([])
  const [included, setIncluded] = useState<string[] | null>(null)
  const [query, setQuery] = useState("")
  const scores = useLastScores()
  const usable = picked.filter((id) => models.some((m) => m.id === id && m.configured))
  const ready = cases.filter((id) => documents[id])
  const selected = ready.filter((id) => (included ? included.includes(id) : !tests[id]))
  const rows = ready.filter((id) =>
    [id, documents[id].file, documents[id].layout]
      .join(" ")
      .toLowerCase()
      .replaceAll("_", " ")
      .includes(query.toLowerCase().replaceAll("_", " ")),
  )
  const all = rows.length > 0 && rows.every((id) => selected.includes(id))
  const running = evaluations.some((e) => e.state === "running")
  const changed = changedSettings(config)
  const count = selected.length * usable.length
  return (
    <div className="flex h-full flex-col">
      <PageHead
        title="Resume reading set"
        actions={
          <Button size="xs" variant="outline" disabled={loading} onClick={refresh}>
            Refresh cases
          </Button>
        }
      >
        {plural(ready.length, "case")} with answer keys · session tests are opt-in
      </PageHead>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                <th className={cn(TH, "w-8 pr-0")}>
                  <Checkbox
                    aria-label="Select all shown"
                    checked={all}
                    onCheckedChange={() =>
                      setIncluded(
                        all
                          ? selected.filter((id) => !rows.includes(id))
                          : [...new Set([...selected, ...rows])],
                      )
                    }
                  />
                </th>
                <th className={TH}>
                  <Input
                    aria-label="Search cases"
                    placeholder="Search cases"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-6 w-44 px-2 text-xs shadow-none md:text-xs"
                  />
                </th>
                <th className={TH}>Layout</th>
                <th className={TH}>Answer key</th>
                <th className={cn(TH, "text-right")}>Size</th>
                <th className={cn(TH, "text-right")}>Best AI accuracy</th>
                <th className={TH} />
              </tr>
            </thead>
            <tbody>
              {rows.map((id) => {
                const c = documents[id]
                return (
                  <tr key={id} className="hover:bg-muted">
                    <td className={cn(TD, "pr-0")}>
                      <Checkbox
                        aria-label={`Include ${c.file}`}
                        checked={selected.includes(id)}
                        onCheckedChange={() => setIncluded(flip(selected, id))}
                      />
                    </td>
                    <td className={TD}>
                      <button
                        type="button"
                        onClick={() => pickCase(id)}
                        className="flex max-w-72 items-center gap-1.5 text-left font-mono text-xs break-all outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                        {c.file}
                      </button>
                      {tests[id] && <div className="text-xs text-brand-ink">Session · {id.slice(-6)}</div>}
                    </td>
                    <td className={cn(TD, "text-muted-foreground")}>
                      {c.layout?.replaceAll("_", " ") || "—"}
                    </td>
                    <td className={TD}>
                      <span className="inline-flex items-center gap-1">
                        <KeyRound className="size-3 text-good" />
                        {plural(c.entries, "entry", "entries")}
                      </span>
                    </td>
                    <td className={cn(TD, "text-right text-muted-foreground tabular-nums")}>
                      {fmtSize(c.size)}
                    </td>
                    <td className={cn(TD, "text-right tabular-nums")}>
                      {scores[id] === undefined ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        fmtPct(scores[id])
                      )}
                    </td>
                    <td className={cn(TD, "text-right")}>
                      <Button variant="ghost" size="xs" onClick={() => pickCase(id)}>
                        Open in Playground
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!rows.length && (
            <p className="p-4 text-muted-foreground">
              {loading ? "Loading test cases…" : "No matching test cases."}
            </p>
          )}
        </div>
        <aside className="w-72 shrink-0 space-y-4 overflow-auto border-l bg-muted p-4">
          <h2 className="font-semibold">Evaluate models</h2>
          <div className="space-y-0.5">
            {models.map((m) => (
              <label
                key={m.id}
                className={cn(
                  "flex items-start gap-2 py-1",
                  m.configured ? "cursor-pointer" : "text-muted-foreground",
                )}
              >
                <Checkbox
                  className="mt-0.5 bg-background"
                  aria-label={m.name}
                  disabled={!m.configured || (usable.length >= 4 && !usable.includes(m.id))}
                  checked={usable.includes(m.id)}
                  onCheckedChange={() => setPicked(flip(usable, m.id))}
                />
                <span className="break-all">
                  {m.name}
                  <span className="block text-xs text-muted-foreground">
                    {m.configured ? m.provider : "Missing key"}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-t pt-3 tabular-nums">
            <dt className="text-muted-foreground">Documents</dt>
            <dd>{selected.length}</dd>
            <dt className="text-muted-foreground">Models</dt>
            <dd>{usable.length}</dd>
            <dt className="font-medium">Planned requests</dt>
            <dd className="font-medium">{count}</dd>
          </dl>
          {!!changed.length && (
            <p className="text-xs text-muted-foreground">Uses playground settings · {changed.join(", ")}</p>
          )}
          <p className="text-xs text-muted-foreground">
            Selected providers receive resume text. Retries and backup models can add calls and cost.
          </p>
          {blankPrompt(config) && (
            <p className="text-xs text-bad">Enter a prompt or discard the edit in Playground.</p>
          )}
          <Button
            size="sm"
            className="w-full"
            disabled={!count || running || pending || loading || blankPrompt(config)}
            onClick={() => start(selected, usable)}
          >
            <Play className="fill-current" />
            Run evaluation
          </Button>
          {running && (
            <Button size="xs" variant="link" onClick={() => go("experiments")}>
              View running evaluation
            </Button>
          )}
        </aside>
      </div>
    </div>
  )
}
