export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

export const pct = (s: { right: number; total: number } | null | undefined) =>
  s && s.total ? (100 * s.right) / s.total : null
export const fmtPct = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}%`)
export const fmtSeconds = (s: number) => (s < 1 ? `${Math.round(s * 1000)}ms` : `${s.toFixed(2)}s`)
export const fmtInt = (n: number) => n.toLocaleString("en-US")
export const fmtSize = (b: number) =>
  b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`
export const fmtDelta = (d: number) => `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function fmtWhen(t: number): string {
  const d = new Date(t)
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5)
  if (days === 0) return `Today, ${time}`
  if (days === 1) return `Yesterday, ${time}`
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`
}

export const fmtMs = (ms: number) =>
  ms >= 10000
    ? `${(ms / 1000).toFixed(1)}s`
    : ms > 0 && ms < 1
      ? "<1ms"
      : `${Math.round(ms).toLocaleString("en-US")}ms`
export const fmtCost = (cost?: number | null) =>
  cost == null ? "—" : cost === 0 ? "$0" : `$${cost.toFixed(cost < 0.01 ? 5 : 3)}`
export const median = (xs: number[]) => {
  if (!xs.length) return null
  const sorted = [...xs].sort((a, b) => a - b)
  const m = sorted.length >> 1
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2
}
