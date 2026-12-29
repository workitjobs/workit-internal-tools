/** Find a displayed field in the original resume without changing how WorkIt scores it. */
import type { Cell, FieldRow } from "./compare"
import { MONTHS } from "./format"
import { fold, overlap, words } from "./score"

export interface SourceQuery {
  value: string
  date: boolean
}

/** Use the same target for clicks, missing values and J/K navigation. */
export function sourceQuery(row: FieldRow, cell?: Cell | null): SourceQuery | null {
  const value =
    (cell && ["extra", "differs", "agree"].includes(cell.status) ? cell.value : row.expected) ??
    row.cells.find((c) => c.value)?.value ??
    row.cells.find((c) => c.before)?.before
  return value ? { value, date: ["start", "end", "date"].includes(row.field) } : null
}

type SourceMode = "pdf" | "docx" | "text"

function datePattern(value: string, mode: SourceMode) {
  // The PDF text layer can split the month and year into separate runs.
  if (value === "Present") {
    const current = "(?:present|current|ongoing)"
    return mode === "pdf" ? current : "(?<![a-z])" + current + "(?![a-z])"
  }
  const parts = /^(Expected )?(?:([A-Z][a-z]{2}) )?(\d{4})$/.exec(value)
  if (!parts) return null
  const [, expected, short, year] = parts
  const qualifier = expected ? "(?:expected\\s*)?" : ""
  if (!short) return qualifier + "(?<![0-9])" + year + "(?![0-9])"
  const month = MONTHS.findIndex((name) => name.startsWith(short))
  if (month < 0) return null
  const names = [MONTHS[month], ...(short === "Sep" ? ["Sept"] : []), short].join("|")
  const number = month < 9 ? "0?" + (month + 1) : String(month + 1)
  // Extracted text can interleave two columns when the year wraps. Require a
  // column separator on both lines and never bridge another number or date.
  const column =
    mode === "text"
      ? "|(?<gap>(?: {2,}|\\t)[^\\d\\s][^\\d\\r\\n]*\\r?\\n[ \\t]*)(?=" + year + "(?: {2}|\\t))"
      : ""
  const named = "(?:" + names + ")\\.?(?:\\s*(?:,\\s*)?" + column + ")" + year
  const sep = "\\s*[/.-]\\s*"
  // In "06/2026 - 08/2026", do not mistake the middle "2026 - 08"
  // for the second date. PDF runs can lack spaces around the dash.
  const iso = year + "[-/]" + number + "(?!" + sep + "[0-9]{4})"
  const numeric = "(?<![0-9])(?:" + number + sep + year + "|" + iso + ")"
  // Two-column extraction can concatenate a state abbreviation and a month.
  // A year must still agree, even when the source omits the word "Expected".
  return qualifier + "(?:" + named + "|" + numeric + ")(?![0-9])"
}

const compactText = (text: string) => fold(text).replace(/\s/g, "")

export function sourcePattern(query: SourceQuery, mode: SourceMode = "text") {
  const date = query.date ? datePattern(query.value, mode) : null
  const value = mode === "pdf" ? compactText(query.value) : query.value.trim()
  const literal = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")
  return new RegExp(date ?? literal, "gi")
}

/** Alternate plain and marked text, leaving any intervening column unmarked. */
export function sourceParts(text: string, query: SourceQuery) {
  const parts: string[] = []
  let cursor = 0
  for (const match of text.matchAll(sourcePattern(query))) {
    const gap = match.groups?.gap
    parts.push(text.slice(cursor, match.index))
    if (gap) {
      const [month, year] = match[0].split(gap)
      parts.push(month, gap, year)
    } else parts.push(match[0])
    cursor = match.index + match[0].length
  }
  parts.push(text.slice(cursor))
  return parts
}

/** Translate the first match to spans in the PDF or Word text runs it crosses. */
export function sourceSpans(texts: string[], query: SourceQuery, mode: "docx" | "pdf" = "docx") {
  const parts = mode === "pdf" ? texts.map(compactText) : texts
  const match = sourcePattern(query, mode).exec(parts.join(""))
  if (!match?.[0]) return []
  const end = match.index + match[0].length
  let pos = 0
  return parts.flatMap((part, index) => {
    const length = part.length
    const from = Math.max(0, match.index - pos)
    const to = Math.min(length, end - pos)
    pos += length
    return to > from ? [{ index, from, to, length }] : []
  })
}

export function sourceLines(text: string, query: SourceQuery) {
  const exact: { line: string; exact: boolean }[] = []
  let lastEnd = -1
  for (const match of text.matchAll(sourcePattern(query))) {
    if (match.index < lastEnd) continue
    const start = text.lastIndexOf("\n", match.index - 1) + 1
    const end = text.indexOf("\n", match.index + match[0].length)
    lastEnd = end < 0 ? text.length : end
    exact.push({ line: text.slice(start, lastEnd).trim(), exact: true })
    if (exact.length === 3) break
  }
  if (exact.length || query.date) return exact
  const want = words(query.value)
  if (!want.size) return []
  const near = text
    .split("\n")
    .map((line) => {
      const have = words(line)
      return { line: line.trim(), s: overlap(want, have), all: [...want].every((w) => have.has(w)) }
    })
    .sort((a, b) => Number(b.all) - Number(a.all) || b.s - a.s)[0]
  return near && (near.all || near.s > 0.15) ? [{ line: near.line, exact: false }] : []
}
