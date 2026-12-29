/** Lines several readings up against an answer key, or against each other when there is none. */
import { MONTHS } from "./format"
import type { AnswerKey, DraftEntry, Reading, Section } from "@/types/wire"
import {
  LISTS,
  SCALARS,
  type ListField,
  type Scalar,
  foldLine,
  fold,
  gotValue,
  overlap,
  pairEntries,
  same,
  scalarOk,
  wantValue,
  words,
} from "./score"

export type CellStatus =
  | "correct"
  | "missing"
  | "incorrect"
  | "extra"
  /** No answer key: this value matches every other column, or does not */
  | "agree"
  | "differs"
  /** Rightly empty, or this column has no reading at all */
  | "blank"
  | "none"

export interface Cell {
  /** Previous reading for this exact field. An empty string means it was missing. */
  before?: string
  status: CellStatus
  value: string | null
  /** With no answer key: columns showing the same value share a letter */
  variant?: string
}
export interface FieldRow {
  id: string
  field: string
  label: string
  expected: string | null
  cells: Cell[]
  long: boolean
  /** Counts toward accuracy; skills and extra values are scored apart */
  scored: boolean
  different: boolean
}
export interface RowGroup {
  id: string
  section: Section | "skills"
  title: string
  subtitle: string | null
  rows: FieldRow[]
}
export type ReadingLike = Pick<Reading, "entries" | "skills" | "canonical_skills"> | null

const LABELS: Record<string, string> = {
  link: "Link",
  title: "Title",
  organization: "Organization",
  location: "Location",
  degree: "Degree",
  field_of_study: "Major",
  gpa: "GPA",
  start: "Start date",
  end: "End date",
  date: "Date",
  issuer: "Issuer",
  section: "Section",
  bullets: "Bullet",
  coursework: "Course",
  tools: "Technology",
  skill: "Skill",
}
const TITLES: Partial<Record<Section, string>> = {
  education: "Institution",
  experience: "Position",
  leadership: "Position",
  projects: "Project name",
  awards: "Award",
  certifications: "Certification",
  custom: "Heading",
}
const ORGS: Partial<Record<Section, string>> = { experience: "Company", awards: "Given by" }
export const SECTION_LABELS: Record<Section | "skills", string> = {
  education: "Education",
  experience: "Experience",
  projects: "Projects",
  leadership: "Leadership",
  awards: "Awards",
  certifications: "Certifications",
  custom: "Custom sections",
  skills: "Skills",
}
export function show(field: string, value: Scalar): string | null {
  if (value === null || value === "") return null
  const text = String(value)
  if (field === "section") return SECTION_LABELS[text as Section] ?? text
  if (text === "present") return "Present"
  const m = /^(expected )?(\d{4})(?:-(\d\d))?$/.exec(text)
  if (m && ["start", "end", "date"].includes(field))
    return `${m[1] ? "Expected " : ""}${m[3] ? `${MONTHS[Number(m[3]) - 1]?.slice(0, 3)} ` : ""}${m[2]}`
  return text
}

const labelOf = (section: Section, field: string) =>
  (field === "title" && TITLES[section]) || (field === "organization" && ORGS[section]) || LABELS[field]

/** An extra line close enough to a missing one to be that line, misread. */
function nearest(item: string, extras: string[]): string | null {
  const want = words(item)
  let best: [number, string] | null = null
  for (const x of extras) {
    const s = overlap(want, words(x))
    if (s >= 0.45 && (!best || s > best[0])) best = [s, x]
  }
  return best?.[1] ?? null
}

const isDifferent = (cells: Cell[]) =>
  cells.some(
    (c) =>
      c.status === "missing" || c.status === "incorrect" || c.status === "extra" || c.status === "differs",
  )

export function compareReadings(answer: AnswerKey | null, readings: ReadingLike[]): RowGroup[] {
  return answer ? againstKey(answer, readings) : againstEachOther(readings)
}

function againstKey(answer: AnswerKey, readings: ReadingLike[]): RowGroup[] {
  const pairs = readings.map((r) => (r ? pairEntries(answer.entries, r.entries) : null))
  const groups: RowGroup[] = answer.entries.map((key, i) => {
    const id = `k${i}`
    const found = readings.map((r, c) => (r && pairs[c]!.has(i) ? r.entries[pairs[c]!.get(i)!] : null))
    const rows: FieldRow[] = []
    const push = (
      field: string,
      suffix: string,
      expected: string | null,
      cells: Cell[],
      long = false,
      scored = true,
    ) =>
      rows.push({
        id: `${id}.${suffix}`,
        field,
        label: labelOf(key.section, field),
        expected,
        cells,
        long,
        scored,
        different: isDifferent(cells),
      })

    for (const name of [...SCALARS[key.section], ...("link" in key ? ["link"] : []), "section"]) {
      const want = name === "section" ? key.section : wantValue(key, name)
      push(
        name,
        name,
        show(name, want),
        found.map((e, c): Cell => {
          if (!readings[c]) return { status: "none", value: null }
          if (!e) return { status: want === null ? "blank" : "missing", value: null }
          const got = name === "section" ? e.section : gotValue(e, name)
          const value = show(name, got)
          const ok = name === "section" ? got === want : scalarOk(name, key, e)
          if (ok) return { status: value === null ? "blank" : "correct", value }
          return { status: value === null ? "missing" : want === null ? "extra" : "incorrect", value }
        }),
      )
    }
    for (const name of LISTS) {
      const wanted = key[name] ?? []
      const spare = found.map((e) =>
        e ? e[name].filter((x) => !wanted.some((w) => foldLine(w) === foldLine(x))) : [],
      )
      wanted.forEach((item, n) =>
        push(
          name,
          `${name}.${n}`,
          item,
          found.map((e, c): Cell => {
            if (!readings[c]) return { status: "none", value: null }
            const hit = e?.[name].find((x) => foldLine(x) === foldLine(item))
            if (hit) return { status: "correct", value: hit }
            const near = name === "bullets" ? nearest(item, spare[c]) : null
            if (!near) return { status: "missing", value: null }
            spare[c].splice(spare[c].indexOf(near), 1)
            return { status: "incorrect", value: near }
          }),
          name === "bullets",
        ),
      )
      extraRows(
        spare,
        (value, cells, n) =>
          push(name, `${name}.x${n}.${foldLine(value).slice(0, 24)}`, null, cells, name === "bullets", false),
        readings,
      )
    }
    return {
      id,
      section: key.section,
      title: key.title,
      subtitle: key.organization ?? key.issuer ?? null,
      rows,
    }
  })

  const loose = readings.map((r, c) =>
    r ? r.entries.filter((_, j) => ![...pairs[c]!.values()].includes(j)) : [],
  )
  for (const [index, cluster] of clusterEntries(loose).entries()) {
    const first = cluster.find(Boolean)!
    const id = `x.${index}.${fold(first.title)}`
    const cells = cluster.map((e, c): Cell =>
      !readings[c]
        ? { status: "none", value: null }
        : e
          ? { status: "extra", value: [e.title, e.organization].filter(Boolean).join(", ") }
          : { status: "blank", value: null },
    )
    groups.push({
      id,
      section: first.section,
      title: first.title,
      subtitle: "Entry not in the answer key",
      rows: [
        {
          id: `${id}.entry`,
          field: "title",
          label: "Entry",
          expected: null,
          cells,
          long: false,
          scored: false,
          different: true,
        },
      ],
    })
  }

  const wanted = answer.skills
  const skillRows = wanted.map((skill): FieldRow => {
    const cells = readings.map((r): Cell => {
      if (!r) return { status: "none", value: null }
      const hit = r.skills.find((x, i) => fold(r.canonical_skills?.[i] ?? x) === fold(skill))
      return hit ? { status: "correct", value: hit } : { status: "missing", value: null }
    })
    return {
      id: `skill.${fold(skill)}`,
      field: "skill",
      label: LABELS.skill,
      expected: skill,
      cells,
      long: false,
      scored: false,
      different: isDifferent(cells),
    }
  })
  extraRows(
    readings.map(
      (r) =>
        r?.skills.filter((x, i) => !wanted.some((w) => fold(w) === fold(r.canonical_skills?.[i] ?? x))) ?? [],
    ),
    (value, cells) =>
      skillRows.push({
        id: `skill.${fold(value)}`,
        field: "skill",
        label: LABELS.skill,
        expected: null,
        cells,
        long: false,
        scored: false,
        different: true,
      }),
    readings,
  )
  groups.push({
    id: "skills",
    section: "skills",
    title: "Skills",
    subtitle: "Scored apart from accuracy",
    rows: skillRows,
  })
  return groups
}

function extraRows(
  spare: string[][],
  push: (value: string, cells: Cell[], n: number) => void,
  readings: ReadingLike[],
) {
  const seen = new Map<string, string>()
  spare.flat().forEach((x) => seen.has(foldLine(x)) || seen.set(foldLine(x), x))
  let n = 0
  for (const [key, value] of seen)
    push(
      value,
      spare.map((list, c): Cell => {
        const hit = list.find((x) => foldLine(x) === key)
        return !readings[c]
          ? { status: "none", value: null }
          : hit
            ? { status: "extra", value: hit }
            : { status: "blank", value: null }
      }),
      n++,
    )
}

/** The same entry across readings, matched in the order the readings list them. */
function clusterEntries(lists: DraftEntry[][]): (DraftEntry | null)[][] {
  const clusters: (DraftEntry | null)[][] = []
  lists.forEach((list, c) => {
    const pairs = pairEntries(
      clusters.map((k) => k.find(Boolean)!),
      list,
    )
    const at = new Map([...pairs].map(([i, j]) => [j, i]))
    list.forEach((entry, j) => {
      const i = at.get(j)
      if (i !== undefined) clusters[i][c] = entry
      else {
        const row: (DraftEntry | null)[] = lists.map(() => null)
        row[c] = entry
        clusters.push(row)
      }
    })
  })
  return clusters
}

function variants(values: (Scalar | undefined)[], field: string): Cell[] {
  const present = values.filter((v) => v !== undefined) as Scalar[]
  const kinds: Scalar[] = []
  for (const v of present) if (!kinds.some((k) => same(field, k, v))) kinds.push(v)
  return values.map((v): Cell => {
    if (v === undefined) return { status: "none", value: null }
    if (kinds.length <= 1) return { status: v === null ? "blank" : "agree", value: show(field, v) }
    return {
      status: "differs",
      value: show(field, v),
      variant: String.fromCharCode(65 + kinds.findIndex((k) => same(field, k, v))),
    }
  })
}

const SECTION_ORDER: Section[] = [
  "education",
  "experience",
  "projects",
  "leadership",
  "awards",
  "certifications",
  "custom",
]

function againstEachOther(readings: ReadingLike[]): RowGroup[] {
  const clusters = clusterEntries(readings.map((r) => r?.entries ?? []))
  const groups = clusters.map((cluster, i): RowGroup => {
    const first = cluster.find(Boolean)!
    const id = `u${i}`
    const rows: FieldRow[] = []
    const push = (field: string, suffix: string, cells: Cell[], long = false) => {
      if (cells.some((c) => c.status !== "blank" && c.status !== "none"))
        rows.push({
          id: `${id}.${suffix}`,
          field,
          label: labelOf(first.section, field),
          expected: null,
          cells,
          long,
          scored: false,
          different: isDifferent(cells),
        })
    }
    const names = new Set(cluster.flatMap((e) => (e ? SCALARS[e.section] : [])))
    if (cluster.some((e) => e?.link)) names.add("link")
    if (cluster.some((e) => e && e.section !== first.section)) names.add("section")
    for (const name of names)
      push(
        name,
        name,
        variants(
          cluster.map((e, c) => (!readings[c] ? undefined : e ? gotValue(e, name) : null)),
          name,
        ),
      )
    for (const name of LISTS)
      listRows(
        cluster.map((e) => e?.[name as ListField] ?? []),
        readings,
        (n, cells) => push(name, `${name}.${n}`, cells, name === "bullets"),
        name === "bullets",
      )
    return {
      id,
      section: first.section,
      title: first.title,
      subtitle: first.organization ?? first.issuer,
      rows,
    }
  })
  groups.sort(
    (a, b) => SECTION_ORDER.indexOf(a.section as Section) - SECTION_ORDER.indexOf(b.section as Section),
  )
  const rows: FieldRow[] = []
  listRows(
    readings.map((r) => r?.skills ?? []),
    readings,
    (n, cells) =>
      rows.push({
        id: `skill.${n}`,
        field: "skill",
        label: LABELS.skill,
        expected: null,
        cells,
        long: false,
        scored: false,
        different: isDifferent(cells),
      }),
  )
  if (rows.length) groups.push({ id: "skills", section: "skills", title: "Skills", subtitle: null, rows })
  return groups
}

function listRows(
  lists: string[][],
  readings: ReadingLike[],
  push: (n: number, cells: Cell[]) => void,
  near = false,
) {
  const rows: (string | null)[][] = []
  lists.forEach((list, c) => {
    const free = () => rows.filter((r) => r[c] === null)
    const place = (item: string, row?: (string | null)[]) => {
      if (!row) rows.push((row = lists.map(() => null)))
      row[c] = item
    }
    const first = (r: (string | null)[]) => r.find((x) => x !== null)!
    // Exact lines first, so a shortened line cannot take another line's row
    const rest = list.filter((item) => {
      const row = free().find((r) => foldLine(first(r)) === foldLine(item))
      if (row) place(item, row)
      return !row
    })
    for (const item of rest) {
      const match = near ? nearest(item, free().map(first)) : null
      place(item, match === null ? undefined : free().find((r) => first(r) === match))
    }
  })
  rows.forEach((row, n) =>
    push(
      n,
      variants(
        row.map((x, c) => (readings[c] ? x : undefined)),
        "text",
      ),
    ),
  )
}

export interface Tally {
  correct: number
  missing: number
  incorrect: number
  extra: number
  differs: number
}
/** One column's counts; the same rows the table shows, so the two never disagree. */
export function tally(groups: RowGroup[], column: number): Tally {
  const t: Tally = { correct: 0, missing: 0, incorrect: 0, extra: 0, differs: 0 }
  for (const g of groups)
    for (const r of g.rows) {
      const s = r.cells[column]?.status
      if (s && s in t) t[s as keyof Tally]++
    }
  return t
}

/** Align both runs together. Entry and bullet order can change on a rerun,
 * particularly for uploads without a key. Only current columns vote on disagreement. */
export function compareWithHistory(
  answer: AnswerKey | null,
  current: ReadingLike[],
  previous: ReadingLike[],
) {
  const groups = compareReadings(answer, [...current, ...previous])
  for (const group of groups) {
    for (const row of group.rows) {
      const live = row.cells.slice(0, current.length)
      const prior = row.cells.slice(current.length)
      row.cells = answer
        ? live
        : variants(
            live.map((c) => (c.status === "none" ? undefined : c.value)),
            row.field,
          )
      row.cells.forEach((cell, i) => {
        const old = prior[i]
        if (old && old.status !== "none" && cell.status !== "none" && !same(row.field, cell.value, old.value))
          cell.before = old.value ?? ""
      })
      row.different = isDifferent(row.cells) || row.cells.some((c) => c.before !== undefined)
    }
  }
  return groups
}
