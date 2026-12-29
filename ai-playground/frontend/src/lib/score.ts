/** Field alignment mirrors WorkIt's reading_score.py. The API owns each score. */
import type { AnswerEntry, DraftEntry, Section } from "@/types/wire"

export const SCALARS: Record<Section, string[]> = {
  education: ["title", "location", "degree", "field_of_study", "gpa", "start", "end"],
  experience: ["title", "organization", "location", "start", "end"],
  leadership: ["title", "organization", "location", "start", "end"],
  projects: ["title", "start", "end"],
  awards: ["title", "organization", "date"],
  certifications: ["title", "issuer"],
  custom: ["title"],
}
export const LISTS = ["bullets", "coursework", "tools"] as const
export type ListField = (typeof LISTS)[number]
export type Scalar = string | number | null

export function fold(value: unknown): string {
  return String(value)
    .normalize("NFKC")
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .split(/\s+/)
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
}
export const foldLine = (v: unknown) => fold(v).replace(/\.+$/, "").trim()

export function words(...values: unknown[]): Set<string> {
  return new Set(values.filter(Boolean).flatMap((v) => fold(v).match(/[a-z0-9]+/g) ?? []))
}

export function overlap(a: Set<string>, b: Set<string>): number {
  const both = [...a].filter((w) => b.has(w)).length
  return both / (a.size + b.size - both || 1)
}

const dated = (v: string | null, yearOnly: boolean) => (v && yearOnly ? v.slice(0, 4) : v)

export function gotValue(e: DraftEntry, name: string): Scalar {
  switch (name) {
    case "organization":
      return e.section === "certifications" ? e.issuer : e.organization
    case "start":
      return dated(e.start_month, e.year_only.includes("start_month"))
    case "end": {
      if (e.end_kind === "present") return "present"
      const end = dated(e.end_month, e.year_only.includes("end_month"))
      return end && e.end_kind === "expected" ? `expected ${end}` : end
    }
    case "date":
      return dated(e.award_date, e.year_only.includes("award_date"))
    default:
      return (e[name as keyof DraftEntry] as Scalar) ?? null
  }
}

export function wantValue(k: AnswerEntry, name: string): Scalar {
  if (name === "end" && k.expected && k.end) return `expected ${k.end}`
  return (k[name as keyof AnswerEntry] as Scalar) ?? null
}

const blank = (v: unknown) => v === null || v === undefined || v === ""

export function same(name: string, want: Scalar, got: Scalar): boolean {
  if (blank(want) || blank(got)) return blank(want) && blank(got)
  if (name === "gpa") return Math.abs(Number(want) - Number(got)) < 0.005
  if (name === "link") {
    const clean = (value: Scalar) =>
      fold(value)
        .replace(/^https:\/\//, "")
        .replace(/\/+$/, "")
    return clean(want) === clean(got)
  }
  return fold(want) === fold(got)
}

/** One date alone read as both a start and an end says the same thing. */
export function scalarOk(name: string, key: AnswerEntry, entry: DraftEntry): boolean {
  const want = wantValue(key, name)
  const got = gotValue(entry, name)
  if (same(name, want, got)) return true
  return (
    name === "start" &&
    want === null &&
    !!key.end &&
    got === gotValue(entry, "end") &&
    same("end", key.end, got)
  )
}

interface Pairable {
  section: Section
  title: string
  organization?: string | null
  issuer?: string | null
}

/** Each key entry's reading entry, by shared title and organization words, closest first. */
export function pairEntries(keys: Pairable[], got: Pairable[]): Map<number, number> {
  const scores: [number, number, number][] = []
  keys.forEach((key, i) => {
    const want = words(key.title, key.organization)
    got.forEach((entry, j) => {
      const have = words(entry.title, entry.organization, entry.issuer)
      if (!want.size || !have.size) return
      const s = overlap(want, have) + (entry.section === key.section ? 0.2 : 0)
      if (s >= 0.35) scores.push([s, i, j])
    })
  })
  scores.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])
  const pairs = new Map<number, number>()
  const taken = new Set<number>()
  for (const [, i, j] of scores) {
    if (pairs.has(i) || taken.has(j)) continue
    pairs.set(i, j)
    taken.add(j)
  }
  return pairs
}
