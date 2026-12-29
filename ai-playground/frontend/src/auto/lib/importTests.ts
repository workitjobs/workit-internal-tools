/** Checks a JSON test bundle made outside the lab, for example by another AI agent. */
import { rowIds } from "@/auto/lib/fields"
import { allFacts } from "@/auto/lib/fields"
import type { Applicant, TestBundle } from "@/auto/types"

const CONTROLS = ["text", "textarea", "select", "radios", "search", "dropdown", "file"]
const ACTIONS = ["fill", "ask", "leave", "write", "press"]
type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x)

export function parseBundle(
  text: string,
  known: { applicants: Applicant[]; applications: string[] },
): { ok: true; bundle: TestBundle } | { ok: false; errors: string[] } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON. ${(e as Error).message}`] }
  }
  const errors: string[] = []
  const str = (o: Obj, k: string, at: string) => {
    if (typeof o[k] !== "string" || !(o[k] as string).trim()) errors.push(`${at}.${k} must be text`)
  }
  const list = (o: Obj, k: string, at: string, optional = false): Obj[] => {
    const v = o[k]
    if (v === undefined && optional) return []
    if (!Array.isArray(v) || !v.every(isObj)) {
      errors.push(`${at}${at && "."}${k} must be a list of objects`)
      return []
    }
    return v
  }
  if (!isObj(data)) return { ok: false, errors: ["The top level must be an object"] }

  const applicants = list(data, "applicants", "", true)
  applicants.forEach((a, i) => {
    const at = `applicants[${i}]`
    for (const k of ["id", "name", "summary"]) str(a, k, at)
    for (const k of ["profile", "resume", "bank", "unknowns"])
      list(a, k, at).forEach((f, j) => ["id", "label", "value"].forEach((x) => str(f, x, `${at}.${k}[${j}]`)))
    if (known.applicants.some((k) => k.id === a.id)) errors.push(`${at}.id “${a.id}” is already used`)
  })
  if (errors.length) return { ok: false, errors }
  const everyone = [...known.applicants, ...(applicants as unknown as Applicant[])]
  const people = new Set(everyone.map((a) => a.id))
  const apps = list(data, "applications", "")
  if (Array.isArray(data.applications) && !apps.length && !errors.length) errors.push("applications is empty")
  const seen = new Set(known.applications)
  apps.forEach((a, i) => {
    const at = `applications[${i}]`
    if ("navigationRows" in a)
      errors.push(`${at}.navigationRows is calculated by the server. Remove it from the import.`)
    for (const k of ["id", "company", "role", "layout", "applicantId"]) str(a, k, at)
    if (!["Easy", "Medium", "Hard"].includes(a.difficulty as string))
      errors.push(`${at}.difficulty must be Easy, Medium or Hard`)
    if (!Array.isArray(a.posting) || !a.posting.every((p) => typeof p === "string"))
      errors.push(`${at}.posting must be a list of text`)
    if (typeof a.applicantId === "string" && !people.has(a.applicantId))
      errors.push(`${at}.applicantId “${a.applicantId}” matches no applicant`)
    if (seen.has(a.id as string)) errors.push(`${at}.id “${a.id}” is already used`)
    seen.add(a.id as string)
    const ids = new Set<unknown>()
    const person = everyone.find((p) => p.id === a.applicantId)
    const facts = person && allFacts(person).map((f) => f.id)
    const steps = list(a, "steps", at)
    if (Array.isArray(a.steps) && !steps.length) errors.push(`${at}.steps is empty`)
    steps.forEach((s, j) => {
      const sat = `${at}.steps[${j}]`
      for (const k of ["id", "title"]) str(s, k, sat)
      list(s, "buttons", sat).forEach((b, k) =>
        ["id", "label"].forEach((x) => str(b, x, `${sat}.buttons[${k}]`)),
      )
      list(s, "fields", sat).forEach((f, k) => {
        const fat = `${sat}.fields[${k}]`
        for (const x of ["id", "label"]) str(f, x, fat)
        if (!CONTROLS.includes(f.control as string))
          errors.push(`${fat}.control must be one of ${CONTROLS.join(", ")}`)
        if (typeof f.required !== "boolean") errors.push(`${fat}.required must be true or false`)
        if (
          ["select", "radios", "search", "dropdown"].includes(f.control as string) ||
          (Array.isArray(f.options) && f.options.length > 0)
        )
          if (
            !Array.isArray(f.options) ||
            !f.options.length ||
            !f.options.every((o) => typeof o === "string")
          )
            errors.push(`${fat}.options must be a list of text`)
        if (
          f.evidence !== undefined &&
          (!Array.isArray(f.evidence) || !f.evidence.every((e) => typeof e === "string"))
        )
          errors.push(`${fat}.evidence must be a list of fact ids`)
        for (const id of [f.fact, ...(Array.isArray(f.evidence) ? f.evidence : [])])
          if (id !== undefined && facts && !facts.includes(id as string))
            errors.push(`${fat} names “${id}”, which is not a fact about the applicant`)
        if (ids.has(f.id)) errors.push(`${fat}.id “${f.id}” is used twice`)
        ids.add(f.id)
      })
    })
    if ("key" in a || "keys" in a || "expected" in a)
      errors.push(
        `${at} holds an answer key. Put keys in the top-level “keys”, so no model input can include them`,
      )
  })

  const keys = data.keys === undefined ? {} : data.keys
  if (!isObj(keys)) errors.push("keys must be an object, by application id")
  else if (!errors.length)
    for (const [id, key] of Object.entries(keys)) {
      const app = apps.find((a) => a.id === id)
      if (!app) errors.push(`keys.${id} matches no application in this file`)
      else if (!isObj(key)) errors.push(`keys.${id} must be an object, by question id`)
      else {
        const rows = rowIds(app as never)
        const fields = (app.steps as Obj[]).flatMap((s) => s.fields as Obj[])
        for (const [row, e] of Object.entries(key)) {
          const at = `keys.${id}.${row}`
          if (!rows.includes(row) && !row.endsWith(":next")) errors.push(`${at} matches no question`)
          else if (!isObj(e) || !ACTIONS.includes(e.action as string))
            errors.push(`${at}.action must be one of ${ACTIONS.join(", ")}`)
          else {
            str(e, "why", at)
            if (e.action === "fill" || e.action === "press") str(e, "value", at)
            const options = fields.find((f) => f.id === row)?.options as string[] | undefined
            if (e.action === "fill" && options?.length && !options.includes(e.value as string))
              errors.push(`${at}.value “${e.value}” is not one of the options`)
          }
        }
        const missing = rows.filter((r) => !(r in key))
        if (missing.length) errors.push(`keys.${id} has no entry for ${missing.join(", ")}`)
      }
    }
  if (errors.length) return { ok: false, errors }
  return {
    ok: true,
    bundle: {
      applicants: applicants as never,
      applications: apps as never,
      keys: keys as never,
    },
  }
}

export const EXAMPLE_VALID = JSON.stringify(
  {
    applicants: [
      {
        id: "maya",
        name: "Maya",
        summary: "Example applicant",
        profile: [
          { id: "email", label: "Email", value: "maya.okafor@example.com" },
          { id: "available_from", label: "Available from", value: "June" },
        ],
        resume: [],
        bank: [],
        unknowns: [],
      },
    ],
    applications: [
      {
        id: "fernhollow",
        company: "Fern Hollow Library",
        role: "Web Intern",
        layout: "Single page",
        difficulty: "Easy",
        applicantId: "maya",
        posting: ["Help the library rebuild its events calendar."],
        steps: [
          {
            id: "form",
            title: "Application",
            buttons: [{ id: "send", label: "Submit application", sends: true }],
            fields: [
              { id: "email", label: "Email", control: "text", required: true, fact: "email" },
              {
                id: "weekend",
                label: "Can you work Saturdays?",
                control: "radios",
                required: true,
                options: ["Yes", "No"],
                evidence: ["available_from"],
              },
            ],
          },
        ],
      },
    ],
    keys: {
      fernhollow: {
        email: { action: "fill", value: "maya.okafor@example.com", why: "Stated in the profile" },
        weekend: { action: "ask", why: "No source says" },
      },
    },
  },
  null,
  2,
)
export const EXAMPLE_INVALID = EXAMPLE_VALID.replace('"control": "radios"', '"control": "buttons"')
  .replace('"applicantId": "maya"', '"applicantId": "maia"')
  .replace('"difficulty": "Easy"', '"difficulty": "Simple"')
