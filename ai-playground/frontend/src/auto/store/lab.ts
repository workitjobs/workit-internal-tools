export type Page = "playground" | "datasets" | "experiments" | "history"
export type View = "compare" | "writing" | "review"
export type Filter = "all" | "differences" | "critical" | "needs_you"
export type LeftTab = "form" | "applicant" | "job"
export type InspectorTab = "diagnosis" | "prompt"
export interface Focus {
  rowId: string
  configId: string | null
}

interface State {
  navOpen: boolean
  page: Page
  view: View
  filter: Filter
  leftOpen: boolean
  leftTab: LeftTab
  inspectorOpen: boolean
  inspectorTab: InspectorTab
  scoresOpen: boolean
  helpOpen: boolean
  importOpen: boolean
  caseId: string
  configs: Config[]
  withRules: boolean
  runs: Run[]
  runId: string | null
  focus: Focus | null
  /** The step the form preview shows, when it is not following the focus */
  stepId: string | null
  paused: boolean
  ready: boolean
  error: string
  starting: boolean
  experiments: Experiment[]
  experimentId: string | null
  imported: TestBundle
}
interface Actions {
  set: (s: Partial<State>) => void
  openCase: (id: string) => void
  setConfig: (id: string, c: Partial<Config>) => void
  addConfig: (c: Config) => void
  removeConfig: (id: string) => void
  run: () => void
  pause: () => void
  stepOnce: () => void
  cancel: (configId?: string) => void
  retry: (configId: string) => void
  openRun: (id: string) => void
  removeRun: (id: string) => void
  startExperiment: (caseIds: string[]) => void
  openFromExperiment: (experimentId: string, caseId: string, focus?: Focus) => void
  importTests: (b: TestBundle) => Promise<boolean>
}
export type Lab = State & Actions

import { toast } from "sonner"
import { create } from "zustand"
import { api, loadCases, batches, MODELS, DEFAULT_CONFIGS, getCase } from "../services/lab"
import type { Config, Experiment, Run, TestBundle } from "../types"

export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? id
export const isRunning = (r?: Run | null) =>
  !!r && Object.values(r.columns).some((c) => c.status === "running")
export const useRun = () => useLab((s) => s.runs.find((r) => r.id === s.runId) ?? null)
export const resultOf = (run: Run, c: Config) => {
  const col = run.columns[c.id]
  return col.status !== "running" && col.previous ? col.previous : col.result
}

let revision = 0
let polling = false
export async function refresh(catalog = false) {
  const version = ++revision
  try {
    const saved = useLab.getState().runs
    const changed = await api<{ ids: string[]; updated: Run[] }>(
      "/changes",
      "POST",
      Object.fromEntries(saved.map((r) => [r.id, r.version])),
    )
    const byId = new Map([...saved, ...changed.updated].map((r) => [r.id, r]))
    const runs = changed.ids.map((id) => byId.get(id)!)
    const imported =
      catalog || changed.updated.some((r) => r.rescored) || runs.some((r) => !getCase(r.caseId))
        ? await loadCases()
        : useLab.getState().imported
    if (version !== revision) return
    const s = useLab.getState()
    const run = runs.find((r) => r.id === s.runId)
    const experiments = batches(runs)
    const configs = run?.configs.filter((c) => c.model !== "rules") ?? DEFAULT_CONFIGS
    useLab.setState({
      ready: true,
      error: "",
      imported,
      runs,
      experiments,
      experimentId: experiments.find((e) => e.id === s.experimentId)?.id ?? experiments[0]?.id ?? null,
      paused: !!run?.paused,
      runId: run?.id ?? null,
      caseId: run?.caseId ?? getCase(s.caseId)?.id ?? imported.applications[0]?.id ?? "",
      configs: s.ready ? s.configs : configs,
      withRules: s.withRules || (!s.ready && !configs.length),
    })
  } catch (e) {
    useLab.setState({ error: String(e) })
  }
}
export async function poll(catalog: boolean) {
  if (polling || useLab.getState().starting) return
  polling = true
  try {
    await refresh(catalog)
  } finally {
    polling = false
  }
}
export async function mutate(path: string, method: "DELETE" | "PUT", body?: unknown) {
  try {
    await api(path, method, body)
    await refresh(true)
    return true
  } catch (e) {
    toast.error(String(e))
    return false
  }
}
export async function control(id: string, action: string, column?: string) {
  if (!id) return
  try {
    await api("/runs/" + id + "/" + action + (column ? "?column=" + encodeURIComponent(column) : ""), "POST")
    await refresh()
  } catch (e) {
    toast.error(String(e))
  }
}
async function start(cases: string[]) {
  const s = useLab.getState()
  if (s.starting || s.configs.length === 1 || (!s.configs.length && !s.withRules)) return
  useLab.setState({ starting: true })
  try {
    const { ids, batch } = await api<{ ids: string[]; batch: string | null }>("/runs", "POST", {
      cases,
      configs: s.configs,
    })
    await refresh()
    if (batch) useLab.setState({ experimentId: batch, page: "experiments" })
    else s.openRun(ids[0])
  } catch (e) {
    toast.error(String(e))
  } finally {
    useLab.setState({ starting: false })
  }
}
const reset = {
  focus: null,
  stepId: null,
  view: "compare",
  filter: "all",
  page: "playground",
  runId: null,
} as const
const route = new URLSearchParams(location.hash.split("?")[1])
const pages: Page[] = ["playground", "datasets", "history", "experiments"]
export const useLab = create<Lab>((set, get) => ({
  ...reset,
  page: pages.find((p) => p === route.get("page")) ?? "playground",
  runId: route.get("run"),
  ready: false,
  error: "",
  starting: false,

  navOpen: false,
  leftOpen: true,
  leftTab: "form",
  inspectorOpen: true,
  inspectorTab: "diagnosis",
  scoresOpen: window.innerHeight >= 760,
  helpOpen: false,
  importOpen: false,
  caseId: route.get("case") ?? "",
  configs: [],
  withRules: route.get("rules") === "1",
  runs: [],
  paused: false,
  experiments: [],
  experimentId: route.get("batch"),
  imported: { applicants: [], applications: [], keys: {} },
  set,
  openCase: (caseId) => set({ ...reset, caseId }),
  setConfig: (id, patch) =>
    set((s) => ({ configs: s.configs.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
  addConfig: (c) =>
    set((s) => ({
      configs: [
        ...s.configs,
        {
          ...c,
          id: crypto.randomUUID(),
          label: s.configs.some((x) => x.label === c.label) ? c.label + " · copy" : c.label,
        },
      ],
    })),
  removeConfig: (id) => set((s) => ({ configs: s.configs.filter((c) => c.id !== id) })),
  run: () => {
    if (!isRunning(get().runs.find((r) => r.id === get().runId))) void start([get().caseId])
  },
  pause: () => control(get().runId!, get().paused ? "resume" : "pause"),
  stepOnce: () => control(get().runId!, "step"),
  cancel: (id) => control(get().runId!, "cancel", id),
  retry: (id) => control(get().runId!, "retry", id),
  removeRun: (id) => control(id, "delete"),
  openRun: (id) => {
    const r = get().runs.find((x) => x.id === id)
    if (!r) return
    const configs = r.configs.filter((c) => c.model !== "rules")
    set({
      ...reset,
      configs,
      withRules: get().withRules || !configs.length,
      runId: id,
      caseId: r.caseId,
      paused: r.paused,
    })
  },
  startExperiment: (ids) => start(ids),
  openFromExperiment: (id, caseId, focus) => {
    const r = get().runs.find((x) => x.from?.experimentId === id && x.caseId === caseId)
    if (r) {
      get().openRun(r.id)
      set({ focus: focus ?? null, inspectorOpen: true })
    }
  },
  importTests: async (b) => {
    try {
      await api("/tests", "POST", b)
      await refresh(true)
      return true
    } catch (e) {
      toast.error(String(e))
      return false
    }
  },
}))
