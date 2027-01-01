import { reviewFieldId, same } from "../../lib/fields"
import { plural } from "@/lib/format"
import { useLab } from "../../store/lab"
import type { Comparison } from "./useColumns"

export function ReviewView({ data }: { data: Comparison }) {
  const set = useLab((s) => s.set)
  const snapshot = data.app.review
  if (!snapshot || !Object.keys(snapshot).length)
    return (
      <p className="p-6 text-muted-foreground">
        No review test exists for this application. Add a review snapshot to the imported form to test final
        review separately.
      </p>
    )
  const rows = data.rows.filter((r) => Object.hasOwn(snapshot, r.id))
  const models = data.columns.filter((c) => c.config.model !== "rules")
  const th = "border-b bg-background px-3 py-2 text-left font-normal align-top"
  // presubmit.review gets the field label without the UI's section prefix.
  const fields = rows.flatMap((r) => r.field ?? [])
  const matches = new Map(
    models.flatMap((m) =>
      (m.result.review?.problems ?? []).map((p) => [p, reviewFieldId(p, fields)] as const),
    ),
  )
  const wrong = (id: string) => {
    const e = data.key?.[id]
    return e?.action === "fill"
      ? ![e.value, ...(e.accept ?? [])].some((x) => same(x, snapshot[id]))
      : e?.action === "ask" || e?.action === "leave"
        ? true
        : null
  }
  return (
    <div className="h-full overflow-auto p-4">
      <h2 className="text-base font-semibold">
        Does the model catch mistakes before the applicant sees the form?
      </h2>
      <p className="mt-1 text-muted-foreground">
        Each model reviews the same saved answers separately from Compare. Findings are linked by unique
        question labels. Check ambiguous findings below.
      </p>
      <table className="mt-4 w-full table-fixed border">
        <thead>
          <tr>
            <th className={th}>On the form</th>
            {models.map((c) => {
              const review = c.result.review
              const flagged = rows.filter((r) => review?.problems.some((p) => matches.get(p) === r.id))
              return (
                <th key={c.config.id} className={th}>
                  <b>{c.config.label}</b>
                  <div className="text-xs">
                    {c.play.previous && "Previous result · "}
                    {!review
                      ? c.play.status === "running"
                        ? "Waiting"
                        : "Not reached"
                      : (review.call.error ??
                        (data.key
                          ? `Caught ${flagged.filter((r) => wrong(r.id)).length} of ${plural(rows.filter((r) => wrong(r.id)).length, "error")} · ${plural(flagged.filter((r) => wrong(r.id) === false).length, "false alarm")}`
                          : "No key"))}
                  </div>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={th}>
                {r.label}
                <div className="text-muted-foreground">{snapshot[r.id]}</div>
                {wrong(r.id) && <span className="text-xs text-bad">{r.expected?.why}</span>}
              </td>
              {models.map((c) => {
                const review = c.result.review
                const findings = review?.problems.filter((p) => matches.get(p) === r.id)
                return (
                  <td className={th} key={c.config.id}>
                    <button
                      className="text-left hover:underline"
                      onClick={() =>
                        set({
                          view: "compare",
                          filter: "all",
                          stepId: null,
                          focus: { rowId: r.id, configId: c.config.id },
                        })
                      }
                    >
                      {!review || review.call.error ? "–" : findings?.join(" ") || "No matching finding"}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {models.map(
        (c) =>
          c.result.review && (
            <section key={c.config.id} className="mt-4">
              <b>{c.config.label}</b>
              {c.result.review.problems
                .filter((p) => matches.get(p) === null)
                .map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              <details>
                <summary className="cursor-pointer text-brand-ink">Review prompt and reply</summary>
                <pre className="whitespace-pre-wrap break-words text-xs">
                  {JSON.stringify(c.result.review.call, null, 2)}
                </pre>
              </details>
            </section>
          ),
      )}
    </div>
  )
}
