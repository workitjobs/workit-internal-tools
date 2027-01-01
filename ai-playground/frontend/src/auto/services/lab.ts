import type { Config, Model, Run, TestBundle, Experiment } from "../types"
import { rowIds } from "../lib/fields"

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch("/auto-apply" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) {
    if (r.status === 404 && ["", "/keys", "/changes"].includes(path))
      throw new Error("Restart the lab server to load Auto Apply")
    const error = await r.json().catch(() => ({}))
    throw new Error(
      Array.isArray(error.detail)
        ? error.detail.map((x: { loc: string[]; msg: string }) => x.loc.join(".") + " " + x.msg).join(", ")
        : (error.detail ?? "Cannot reach Auto Apply"),
    )
  }
  return r.json()
}

let catalog: TestBundle = { applicants: [], applications: [], keys: {} }
export let MODELS: Model[] = []
export let DEFAULT_CONFIGS: Config[] = []
// A user can compare the same model with several settings. Keep its
// columns distinguishable, including from the built-in baseline.
export function distinctLabel(name: string, configs: Config[]) {
  const taken = new Set(["Rules only", ...configs.map((c) => c.label.trim())])
  const base = name.trim()
  if (!taken.has(base)) return base
  let copy = base + " · copy"
  for (let n = 2; taken.has(copy); n++) copy = base + " · copy " + n
  return copy
}

export async function loadCases() {
  const [info, keys] = await Promise.all([
    api<
      Omit<TestBundle, "keys"> & {
        models: { id: string; model: string; configured: boolean }[]
        defaults: { temperature: number; timeout: number }
      }
    >(""),
    api<TestBundle["keys"]>("/keys"),
  ])
  catalog = { ...info, keys }
  MODELS = info.models.filter((x) => x.configured).map((x) => ({ id: x.id, name: x.model, provider: x.id }))
  DEFAULT_CONFIGS = []
  MODELS.slice(0, 2).forEach((m, i) =>
    DEFAULT_CONFIGS.push({
      id: "config" + i,
      label: distinctLabel(m.name, DEFAULT_CONFIGS),
      model: m.id,
      maxTokens: 2048,
      temperature: info.defaults.temperature ?? 0,
      timeout: info.defaults.timeout ?? 30,
      retries: 0,
    }),
  )
  return catalog
}
export const listCases = () => catalog.applications
export const listApplicants = () => catalog.applicants
export const getCase = (id: string) => listCases().find((a) => a.id === id)!
export const getApplicant = (id: string) => listApplicants().find((a) => a.id === id)!
export const getKey = (id: string) => catalog.keys[id]
export const questionCount = (a: TestBundle["applications"][number]) => rowIds(a).length
export function batches(runs: Run[]): Experiment[] {
  const groups = new Map<string, Run[]>()
  for (const r of runs) {
    if (r.from) {
      const id = r.from.experimentId
      groups.set(id, [...(groups.get(id) ?? []), r])
    }
  }
  return Array.from(groups, ([id, group]) => {
    const first = group[0]
    const status = group.flatMap((r) => Object.values(r.columns).map((c) => c.status))
    return {
      id,
      name: first.from!.name,
      createdAt: first.createdAt,
      caseIds: group.map((r) => r.caseId),
      configs: first.configs,
      runs: group,
      elapsed: status.filter((s) => s !== "running").length / status.length,
      state: status.includes("running") ? "running" : status.includes("canceled") ? "canceled" : "done",
    }
  })
}
export const getColumn = (e: Experiment, id: string, c: Config) =>
  e.runs.find((r) => r.caseId === id)!.columns[c.id]
