import type { Applicant, Fact, Application, FormStep } from "@/auto/types"
export const allFacts = (a: Applicant): Fact[] => [...a.profile, ...a.resume, ...a.bank]
export const factOf = (a: Applicant, id?: string) => (id ? allFacts(a).find((f) => f.id === id) : undefined)

export const fold = (value: string) => {
  const s = value.trim().toLowerCase().replaceAll("−", "-")
  if (/^\+?[\d ()-]+$/.test(s) && s.replace(/\D/g, "").length >= 7 && !s.startsWith("-"))
    return s.replace(/[ ()-]/g, "")
  return s.replace(/\s+/g, "")
}
export const same = (a: string | null, b: string | null) => a !== null && b !== null && fold(a) === fold(b)
export const navigationRow = (app: Application, s: FormStep) => app.navigationRows?.includes(s.id + ":next")
export const rowIds = (app: Application) =>
  app.steps.flatMap((s) => [...s.fields.map((f) => f.id), ...(navigationRow(app, s) ? [s.id + ":next"] : [])])
