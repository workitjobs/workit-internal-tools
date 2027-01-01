import type { Applicant, Fact, Application, ColumnResult, FormStep, FormField, Claim } from "@/auto/types"
export const allFacts = (a: Applicant): Fact[] => [...a.profile, ...a.resume, ...a.bank]
export const factOf = (a: Applicant, id?: string) => (id ? allFacts(a).find((f) => f.id === id) : undefined)

export const fold = (value: string) => {
  const s = value.trim().toLowerCase().replaceAll("−", "-")
  if (/^\+?[\d ()-]+$/.test(s) && s.replace(/\D/g, "").length >= 7 && !s.startsWith("-"))
    return s.replace(/[ ()-]/g, "")
  return s.replace(/\s+/g, "")
}
export const same = (a: string | null, b: string | null) => a !== null && b !== null && fold(a) === fold(b)
// Always surface a blocked button, even if the server found no choice to grade.
export function navigationRow(app: Application, step: FormStep, results: ColumnResult[] = []) {
  const id = step.id + ":next"
  return app.navigationRows?.includes(id) || results.some((col) => col.rows[id]?.refused)
}
export const rowIds = (app: Application, results?: ColumnResult[]) =>
  app.steps.flatMap((s) => [
    ...s.fields.map((f) => f.id),
    ...(navigationRow(app, s, results) ? [s.id + ":next"] : []),
  ])

/** Only a unique question can be credited. Keep ambiguous findings for manual review. */
export function reviewFieldId(finding: string, fields: Pick<FormField, "label" | "id">[]) {
  const text = finding.toLowerCase()
  const matches = fields.filter((f) => {
    const label = f.label.trim().toLowerCase()
    if (!label) return false
    for (let at = text.indexOf(label); at !== -1; at = text.indexOf(label, at + 1)) {
      const around = text.charAt(at - 1) + text.charAt(at + label.length)
      if (!/[\p{L}\p{N}]/u.test(around)) return true
    }
    return false
  })
  return matches.length === 1 ? matches[0].id : null
}

/** The checker reports literal matches in reading order, including repeated claims. */
export function draftParts(text: string, claims: Claim[]): { text: string; claim?: Claim }[] {
  const out: { text: string; claim?: Claim }[] = []
  let from = 0
  for (const claim of claims) {
    const at = text.indexOf(claim.quote, from)
    if (at === -1) continue
    if (at > from) out.push({ text: text.slice(from, at) })
    out.push({ text: claim.quote, claim })
    from = at + claim.quote.length
  }
  if (from < text.length) out.push({ text: text.slice(from) })
  return out
}
