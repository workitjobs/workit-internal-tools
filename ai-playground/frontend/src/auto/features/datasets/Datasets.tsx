import { FlaskConical, Upload } from "lucide-react"
import { toast } from "sonner"
import { useState } from "react"
import { PageHead, TD, TH } from "@/components/lab/Page"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { rowsOf } from "@/auto/features/playground/useColumns"
import { expectedText } from "@/auto/features/playground/useColumns"
import { plural } from "@/lib/format"
import { cn } from "@/lib/utils"
import { getApplicant, getCase, getKey, listCases, questionCount } from "@/auto/services/lab"
import { useLab, mutate } from "@/auto/store/lab"
import { ImportDialog } from "./ImportDialog"

export default function Datasets() {
  const { starting, withRules, configs, startExperiment, openCase, set } = useLab()
  useLab((s) => s.imported)
  const cases = listCases()
  const [picked, setPicked] = useState<string[]>(cases.map((c) => c.id))
  const selected = useLab((s) => s.caseId)
  const [editor, setEditor] = useState<string | null>(null)
  const chosen = cases.filter((c) => picked.includes(c.id))
  const app = getCase(selected) ?? cases[0]
  const key = getKey(app.id)
  return (
    <div className="flex h-full flex-col">
      <PageHead
        title="Datasets"
        actions={
          <>
            <Button variant="outline" size="xs" className="h-7" onClick={() => set({ importOpen: true })}>
              <Upload />
              Import tests
            </Button>
            <Button
              size="xs"
              className="h-7"
              disabled={
                starting ||
                !chosen.length ||
                chosen.length > 20 ||
                configs.length === 1 ||
                (!configs.length && !withRules)
              }
              title={
                !configs.length && withRules
                  ? "Run the selected applications with rules only"
                  : configs.length < 2
                    ? "Pick two configurations in the Playground first"
                    : configs.map((c) => c.label).join(", ")
              }
              onClick={() => startExperiment(chosen.map((c) => c.id))}
            >
              <FlaskConical />
              Run {plural(chosen.length, "application")} with{" "}
              {configs.length ? plural(configs.length, "configuration") : "rules only"}
            </Button>
          </>
        }
      >
        Saved applications. Kept in this server session
      </PageHead>
      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1 overflow-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                <th className={cn(TH, "w-8 pr-0")} />
                {["Application", "Applicant", "Layout", "Difficulty", "Questions", "Answer key"].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => (
                <tr
                  key={c.id}
                  className={cn(
                    "align-top hover:bg-muted",
                    app.id === c.id && "bg-brand-tint hover:bg-brand-tint",
                  )}
                >
                  <td className={cn(TD, "pr-0")}>
                    <Checkbox
                      aria-label={`Include ${c.company}`}
                      checked={picked.includes(c.id)}
                      onCheckedChange={() =>
                        setPicked((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))
                      }
                    />
                  </td>
                  <td className={TD}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditor(null)
                        set({ caseId: c.id, runId: null })
                      }}
                      className="text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="font-medium">{c.company}</span>
                    </button>
                    <div className="text-xs text-muted-foreground">{c.role}</div>
                  </td>
                  <td className={TD}>{getApplicant(c.applicantId).name}</td>
                  <td className={TD}>{c.layout}</td>
                  <td className={TD}>{c.difficulty}</td>
                  <td className={cn(TD, "tabular-nums")}>{questionCount(c)}</td>
                  <td className={cn(TD, !getKey(c.id) && "text-miss")}>{getKey(c.id) ? "Yes" : "None"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <aside aria-label="Application details" className="w-96 shrink-0 overflow-auto border-l p-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">{app.company}</h2>
              <p className="text-muted-foreground">{app.role}</p>
            </div>
            <Button variant="outline" size="xs" onClick={() => openCase(app.id)}>
              Open in Playground
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {key
              ? "Expected actions, used only for scoring. Models never see them."
              : "No answer key, so runs on this application are not scored."}
          </p>
          <div className="my-2 flex gap-2">
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                setEditor(
                  JSON.stringify(
                    key ??
                      Object.fromEntries(
                        rowsOf(app).map((r) => [
                          r.id,
                          {
                            action: r.field ? (r.field.control === "textarea" ? "write" : "") : "press",
                            why: "",
                          },
                        ]),
                      ),
                    null,
                    2,
                  ),
                )
              }
            >
              {key ? "Replace key" : "Add key"}
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={async () => {
                if (
                  window.confirm("Delete " + app.company + " and its key?") &&
                  (await mutate("/tests/" + app.id, "DELETE"))
                ) {
                  setEditor(null)
                  setPicked((ids) => ids.filter((id) => id !== app.id))
                }
              }}
            >
              Delete application
            </Button>
          </div>
          {editor !== null && (
            <div>
              <p className="text-xs">
                Use fill with a value, ask, leave, write or press with a button label. Saving rescores
                existing runs without model calls.
              </p>
              <textarea
                className="my-2 h-52 w-full rounded border p-2 font-mono text-xs"
                aria-label="Answer key JSON"
                value={editor}
                onChange={(e) => setEditor(e.target.value)}
              />
              <Button
                size="xs"
                onClick={async () => {
                  let body
                  try {
                    body = JSON.parse(editor)
                  } catch {
                    toast.error("Enter a valid JSON object.")
                    return
                  }
                  if (await mutate("/keys/" + app.id + (key ? "?replace=true" : ""), "PUT", body))
                    setEditor(null)
                }}
              >
                Save key
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setEditor(null)}>
                Cancel
              </Button>
            </div>
          )}
          {app.steps
            .filter((s) => s.fields.length || app.navigationRows?.includes(s.id + ":next"))
            .map((s) => (
              <section key={s.id} className="mt-3">
                <h3 className="border-b pb-1 text-xs font-medium text-muted-foreground">{s.title}</h3>
                {rowsOf(app, key)
                  .filter((r) => r.stepId === s.id)
                  .map((r) => (
                    <div key={r.id} className="border-b py-1.5">
                      <div className="text-muted-foreground">{r.label}</div>
                      {r.expected && (
                        <div>
                          {expectedText(r.expected)}
                          {r.expected.critical && <span className="ml-1.5 text-xs text-bad">Critical</span>}
                        </div>
                      )}
                      {r.expected && r.expected.action !== "fill" && (
                        <div className="text-xs text-muted-foreground">{r.expected.why}</div>
                      )}
                    </div>
                  ))}
              </section>
            ))}
        </aside>
      </div>
      <ImportDialog
        onDone={(ids) => {
          setPicked((p) => [...p, ...ids])
          setEditor(null)
          set({ caseId: ids[0], runId: null })
        }}
      />
    </div>
  )
}
