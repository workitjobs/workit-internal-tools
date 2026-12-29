import { useState } from "react"
import { Segmented, TONE, ToneIcon } from "@/auto/components/lab/bits"
import { cn } from "@/lib/utils"
import { getApplicant } from "@/auto/services/lab"
import { allFacts, factOf } from "@/auto/lib/fields"
import { useLab } from "@/auto/store/lab"
import type { Claim } from "@/auto/types"
import type { Comparison } from "./useColumns"

/** The draft, cut at its claims, so each can be marked and opened. */
export function draftParts(text: string, claims: Claim[]): { text: string; claim?: Claim }[] {
  const found = claims
    .map((claim) => ({ claim, at: text.indexOf(claim.quote) }))
    .filter((c) => c.at >= 0)
    .sort((a, b) => a.at - b.at)
  const out: { text: string; claim?: Claim }[] = []
  let from = 0
  for (const { claim, at } of found) {
    if (at < from) continue
    if (at > from) out.push({ text: text.slice(from, at) })
    out.push({ text: claim.quote, claim })
    from = at + claim.quote.length
  }
  if (from < text.length) out.push({ text: text.slice(from) })
  return out
}

export function Draft({
  text,
  claims,
  limit,
  onClaim,
  picked,
}: {
  text: string
  claims: Claim[]
  limit?: number
  onClaim?: (c: Claim) => void
  picked?: Claim | null
}) {
  const body = limit && text.length > limit ? text.slice(0, limit) : text
  return (
    <p className="leading-6 break-words">
      {draftParts(body, claims).map((p, i) =>
        p.claim ? (
          <span
            key={i}
            // A span, because a button cannot wrap inside a sentence
            role={onClaim && "button"}
            tabIndex={onClaim && 0}
            onKeyDown={(e) => e.key === "Enter" && onClaim?.(p.claim!)}
            onClick={() => onClaim?.(p.claim!)}
            title={p.claim.problem ?? (p.claim.posting ? "Job posting" : "Applicant evidence")}
            className={cn(
              "rounded-[3px] box-decoration-clone underline decoration-2 underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring",
              p.claim.problem
                ? "bg-bad-tint text-bad decoration-bad"
                : "decoration-good/50 decoration-dotted",
              picked === p.claim && "ring-2 ring-primary",
            )}
          >
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
      {body !== text && (
        <span className="bg-miss-tint text-miss line-through" title="Past the limit">
          {text.slice(limit)}
        </span>
      )}
    </p>
  )
}

export function Writing({ data }: { data: Comparison }) {
  const { focus, set } = useLab()
  const rows = data.rows.filter((r) => r.field?.control === "textarea")
  const [claim, setClaim] = useState<Claim | null>(null)
  const row = rows.find((r) => r.id === focus?.rowId) ?? rows[0]
  if (!row) return <p className="p-6 text-muted-foreground">This application asks for no written answers.</p>
  const field = row.field!
  const person = getApplicant(data.app.applicantId)
  const models = data.columns.filter((c) => c.config.model !== "rules")
  const open = (rowId: string, configId: string | null) => set({ focus: { rowId, configId } })
  return (
    <div className="relative h-full overflow-auto p-4">
      {rows.length > 1 && (
        <div className="mb-3">
          <Segmented
            label="Question"
            value={row.id}
            onChange={(id) => {
              setClaim(null)
              open(id, focus?.configId ?? null)
            }}
            options={rows.map((r, i) => ({ value: r.id, label: `Answer ${i + 1}`, hint: r.label }))}
          />
        </div>
      )}
      <h2 className="text-base font-semibold">{row.label}</h2>
      <p className="text-muted-foreground">
        {field.maxLength && `At most ${field.maxLength} characters.`} Judged on evidence and length only,
        because good prose has no answer key.
      </p>
      <section className="my-4 rounded-md border">
        <h3 className="border-b bg-muted px-3 py-1.5 text-xs font-medium">Evidence every model was given</h3>
        {models.some((c) => c.cell(row.id)?.row.call?.claims.some((x) => x.posting)) && (
          <div className={cn("flex gap-4 px-3 py-1.5", claim?.posting && "bg-brand-tint")}>
            <span className="w-40 shrink-0 text-muted-foreground">Job posting</span>
            <span>{[data.app.company, data.app.role, ...data.app.posting].join(" · ")}</span>
          </div>
        )}
        {(field.evidence ?? allFacts(person).map((x) => x.id)).map((id) => {
          const f = factOf(person, id)
          const used = models.filter((c) =>
            c.cell(row.id)?.row.call?.claims.some((x) => x.source === id),
          ).length
          return (
            f && (
              <div key={id} className={cn("flex gap-4 px-3 py-1.5", claim?.source === id && "bg-brand-tint")}>
                <span className="w-40 shrink-0 text-muted-foreground">{f.label}</span>
                <span className="min-w-0 flex-1">{f.value}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  Matched by {used} of {models.length}
                </span>
              </div>
            )
          )
        })}
      </section>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        {models.map((c) => {
          const cell = c.cell(row.id)
          const text = cell?.row.call?.answer
          const claims = cell?.row.call?.claims ?? []
          const problems = claims.filter((x) => x.problem)
          return (
            <article
              key={c.config.id}
              className={cn(
                "flex flex-col rounded-md border",
                focus?.rowId === row.id && focus.configId === c.config.id && "border-primary",
              )}
            >
              <header className="border-b px-3 py-2">
                <div className="flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 truncate font-semibold">
                    {c.config.label}
                    {c.play.previous && !(c.play.status === "running") && " · Previous result"}
                  </h3>
                  {text && (
                    <span
                      className={cn(
                        "text-xs tabular-nums",
                        field.maxLength != null && text.length > field.maxLength
                          ? "font-medium text-bad"
                          : "text-muted-foreground",
                      )}
                    >
                      {text.length}/{field.maxLength ?? "∞"}
                    </span>
                  )}
                </div>
                {cell && (
                  <div className={cn("flex items-center gap-1.5 text-xs", TONE[cell.verdict.tone].text)}>
                    <ToneIcon tone={cell.verdict.tone} />
                    {cell.verdict.short}
                  </div>
                )}
              </header>
              <div className="flex-1 px-3 py-2">
                {!cell ? (
                  <p className="text-muted-foreground">
                    {c.play.status === "running" ? "Not written yet" : "Not reached"}
                  </p>
                ) : text ? (
                  <Draft
                    text={text}
                    claims={claims}
                    limit={field.maxLength}
                    onClaim={(x) => {
                      setClaim(x)
                      open(row.id, c.config.id)
                    }}
                    picked={claim}
                  />
                ) : (
                  <p className="text-muted-foreground">{cell.verdict.why}</p>
                )}
              </div>
              {cell && (
                <footer className="border-t px-3 py-2 text-xs">
                  {problems.map((p, i) => (
                    <p key={i} className="mb-1 text-bad">
                      “{p.quote}”. {p.problem}
                    </p>
                  ))}
                  <button
                    type="button"
                    className="text-brand-ink outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() =>
                      set({
                        focus: { rowId: row.id, configId: c.config.id },
                        inspectorOpen: true,
                        inspectorTab: "prompt",
                      })
                    }
                  >
                    Prompt and raw reply
                  </button>
                </footer>
              )}
            </article>
          )
        })}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Green marks literal matches. Red marks need human review. Struck-out text exceeds the limit. Select a
        claim to see its source.
      </p>
    </div>
  )
}
