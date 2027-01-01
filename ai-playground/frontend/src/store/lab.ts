import type { SourceQuery } from "@/lib/source"
import { toast } from "sonner"
import { create } from "zustand"
import { blankPrompt, DEFAULT_CONFIG } from "@/lib/config"
import type { RunConfig, GitContext, CaseDetails, ReaderDefaults } from "@/types/wire"
import type { Evaluation, InspectorTab } from "@/types/lab"
import { available } from "@/lib/models"
import { outcomeOf } from "@/lib/outcome"
import { api, describe } from "@/services"
import type { Experiment, LabModel, ModelRunState, ReadingMode, ResultView, Source } from "@/types/lab"
import { KEEP, loadHistory, saveHistory } from "./history"

export type Page = "experiments" | "playground" | "datasets" | "history" | "settings"
interface Focus {
  stage?: boolean
  rowId: string
  groupId: string
  modelId: string | null
  find: SourceQuery | null
}
interface LabState {
  config: RunConfig
  promptEdit: { original: string | null; initial: string } | null
  setConfig: (patch: Partial<RunConfig>) => void
  git: GitContext | null
  defaults: ReaderDefaults | null
  documents: Record<string, CaseDetails>
  inspectorTab: InspectorTab
  openEvalCase: (job: Evaluation, caseId: string) => Promise<void>
  page: Page
  theme: "light" | "dark"
  navOpen: boolean
  models: LabModel[]
  cases: string[]
  tests: Record<string, string>
  loading: boolean
  catalogError: string | null
  opening: boolean
  source: Source | null
  selected: string[]
  currentId: string | null
  experiments: Experiment[]
  view: ResultView
  mode: ReadingMode
  showParser: boolean
  diffOnly: boolean
  section: string
  docOpen: boolean
  inspectorOpen: boolean
  inspectModel: string | null
  focus: Focus | null

  set: (patch: Partial<LabState>) => void
  go: (page: Page) => void
  refresh: () => Promise<void>
  pickCase: (id: string) => void
  upload: (file: File) => Promise<void>
  clearSource: () => void
  toggleModel: (id: string) => void
  run: () => void
  runOne: (modelId: string) => void
  cancel: (modelId?: string) => void
  setBaseline: (id: string | null) => void
  openExperiment: (id: string, baselineId?: string | null) => void
  rename: (id: string, name: string) => void
  remove: (id: string) => void
  clearHistory: () => void
}

const message = (error: unknown) => (error instanceof Error ? error.message : "The request failed.")
const busy = (m: ModelRunState) => m.status === "running" || m.status === "waiting"
const fresh = (model: LabModel, system_prompt: string | null, before?: ModelRunState): ModelRunState => ({
  system_prompt,
  previousPrompt: before?.result ? before.system_prompt : before?.previousPrompt,
  model,
  status: "running",
  startedAt: Date.now(),
  result: null,
  error: null,
  previous: before?.result ?? before?.previous ?? null,
})

function initialTheme() {
  try {
    return localStorage.getItem("workit.reader.theme") === "dark" ? "dark" : "light"
  } catch {
    return "light"
  }
}

export const useLab = create<LabState>((set, get) => {
  // A reply may arrive after abort, or after a retry replaced the same column.
  const controllers = new Map<string, AbortController>()
  let preview: AbortController | null = null
  const patch = (id: string, update: (e: Experiment) => Experiment) =>
    set((s) => ({ experiments: s.experiments.map((e) => (e.id === id ? update(e) : e)) }))

  function settle(id: string, modelId: string, changes: Partial<ModelRunState>) {
    patch(id, (e) => {
      const state = e.models[modelId]
      const models = {
        ...e.models,
        [modelId]: {
          ...state,
          ...changes,
          startedAt: null,
          previousPrompt: changes.result ? undefined : state.previousPrompt,
          previous: changes.result ? null : state.previous,
        },
      }
      return {
        ...e,
        models,
        parser: changes.result?.parser ?? e.parser,
        git: changes.result?.git ?? e.git,
        finished: !Object.values(models).some(busy),
      }
    })
  }

  async function execute(id: string, source: Source, config: RunConfig, model?: LabModel) {
    const key = model?.id ?? "parser"
    const controller = new AbortController()
    controllers.set(key, controller)
    const signal = controller.signal
    try {
      if (model) {
        const result = await api.runModel(source, model, signal, config)
        if (!signal.aborted) settle(id, key, { status: outcomeOf(result.run), result })
      } else {
        const { parser, trace, git } = await api.runParser(source, signal)
        if (!signal.aborted) patch(id, (e) => ({ ...e, parser, trace, git, finished: true }))
      }
    } catch (error) {
      if (signal.aborted) return
      if (model) settle(id, key, { status: "failed", error: message(error) })
      else patch(id, (e) => ({ ...e, parserError: message(error), finished: true }))
    } finally {
      if (controllers.get(key) === controller) controllers.delete(key)
    }
  }

  function replaceSource(source: Source | null) {
    preview?.abort()
    preview = null
    get().cancel()
    const old = get().source
    if (old?.type === "upload" && old !== source) URL.revokeObjectURL(old.doc.url)
    set({
      source,
      opening: false,
      currentId: null,
      focus: null,
      inspectorOpen: false,
      inspectModel: null,
      page: "playground",
      section: "all",
      diffOnly: false,
      docOpen: true,
    })
  }

  async function openSource(input: File | string, historyId?: string) {
    preview?.abort()
    const controller = new AbortController()
    preview = controller
    set({ opening: true })
    try {
      const source = await api.preview(input, controller.signal)
      if (controller.signal.aborted) {
        if (source.type === "upload") URL.revokeObjectURL(source.doc.url)
        return
      }
      if (historyId) {
        if (get().currentId === historyId) set({ source })
      } else replaceSource(source)
    } catch (error) {
      if (!controller.signal.aborted)
        toast.error(historyId ? "Preview unavailable. Showing saved results." : message(error))
    } finally {
      if (preview === controller) {
        preview = null
        set({ opening: false })
      }
    }
  }

  return {
    page: "playground",
    theme: initialTheme(),
    config: DEFAULT_CONFIG,
    promptEdit: null,
    setConfig: (patch) => set((s) => ({ config: { ...s.config, ...patch } })),
    git: null,
    defaults: null,
    documents: {},
    inspectorTab: "field",
    navOpen: false,
    models: [],
    cases: [],
    tests: {},
    loading: true,
    catalogError: null,
    opening: false,
    source: null,
    selected: [],
    currentId: null,
    experiments: loadHistory(),
    view: "fields",
    mode: "ai",
    showParser: false,
    diffOnly: false,
    section: "all",
    docOpen: true,
    inspectorOpen: false,
    inspectModel: null,
    focus: null,
    set,
    go: (page) => set({ page }),
    refresh: async () => {
      set({ loading: true, catalogError: null })
      try {
        const catalog = await api.catalog()
        set({
          models: catalog.models.map(describe),
          git: catalog.git,
          defaults: catalog.defaults,
          documents: catalog.documents,
          cases: catalog.cases,
          tests: catalog.tests ?? {},
          loading: false,
        })
      } catch (error) {
        set({ loading: false, catalogError: message(error) })
      }
    },
    pickCase: (id) => void openSource(id),
    clearSource: () => replaceSource(null),
    upload: (file) => openSource(file),
    toggleModel: (id) => {
      const { selected, cancel } = get()
      if (selected.includes(id)) {
        cancel(id)
        const remaining = selected.filter((m) => m !== id)
        set({
          selected: remaining,
          focus: null,
          ...(!remaining.length && get().view === "response" ? { view: "fields" } : {}),
        })
      } else if (selected.length < 4) set({ selected: [...selected, id], mode: "ai", focus: null })
    },
    run: () => {
      const s = get()
      const source = s.source
      const before = current(s)
      if (!source || s.opening || s.loading || s.catalogError || (before && !before.finished)) return
      if (blankPrompt(s.config)) return
      const models = s.selected.map((id) => available(id, s.models, before)).filter((m): m is LabModel => !!m)
      if (models.length !== s.selected.length)
        return toast.error("Remove unavailable models before starting.")
      const id = crypto.randomUUID()
      const { file, answer } = source.doc
      const experiment: Experiment = {
        id,
        name: file.replace(/\.(pdf|docx)$/i, ""),
        createdAt: Date.now(),
        source: { type: source.type, id: source.doc.id, file },
        answer,
        config: s.config,
        git: s.git,
        modelIds: s.selected,
        baselineId: before?.id ?? null,
        parser: null,
        parserError: null,
        finished: false,
        models: Object.fromEntries(
          models.map((m) => [m.id, fresh(m, s.config.system_prompt, before?.models[m.id])]),
        ),
      }
      set({
        experiments: [experiment, ...s.experiments].slice(0, KEEP),
        currentId: id,
        focus: null,
        mode: models.length ? (s.mode === "rules" ? "ai" : s.mode) : "rules",
        view: !models.length && s.view === "response" ? "fields" : s.view,
      })
      if (models.length) models.forEach((m) => void execute(id, source, s.config, m))
      else void execute(id, source, s.config)
    },
    runOne: (key) => {
      const s = get()
      const e = current(s)
      const model = available(key, s.models, e)
      if (
        !e ||
        !model ||
        blankPrompt(s.config) ||
        s.opening ||
        s.loading ||
        s.catalogError ||
        controllers.has(key) ||
        controllers.has("parser")
      )
        return
      if (!s.source) return toast.error("Reopen the document before retrying.")
      patch(e.id, (x) => ({
        ...x,
        finished: false,
        parserError: null,
        modelIds: x.modelIds.includes(key) ? x.modelIds : [...x.modelIds, key],
        models: { ...x.models, [key]: fresh(model, s.config.system_prompt, x.models[key]) },
      }))
      // Keep the experiment's sampling controls, but honor the prompt visible now.
      void execute(e.id, s.source, { ...e.config, system_prompt: s.config.system_prompt }, model)
    },
    cancel: (modelId) => {
      const id = get().currentId
      if (!id) return
      for (const [key, controller] of controllers) {
        if (modelId && modelId !== key) continue
        controller.abort()
        controllers.delete(key)
        if (key === "parser")
          patch(id, (e) => ({ ...e, finished: true, parserError: "Parser request canceled." }))
        else settle(id, key, { status: "canceled" })
      }
    },
    setBaseline: (baselineId) => {
      const id = get().currentId
      if (id) patch(id, (e) => ({ ...e, baselineId }))
    },
    openExperiment: (id, baselineId) => {
      const e = get().experiments.find((x) => x.id === id)
      if (!e) return
      const now = get().source
      if (id !== get().currentId || get().opening) replaceSource(now?.doc.id === e.source.id ? now : null)
      if (baselineId !== undefined) patch(id, (x) => ({ ...x, baselineId }))
      set({
        page: "playground",
        currentId: id,
        selected: e.modelIds,
        config: e.config,
        promptEdit: null,
        focus: null,
        inspectorOpen: false,
        inspectModel: null,
        section: "all",
        diffOnly: false,
        view: "fields",
        mode: e.modelIds.length ? "ai" : "rules",
      })
      if (e.source.type === "case" && !get().source) void openSource(e.source.id, id)
    },
    openEvalCase: async (job, caseId) => {
      const models = get().models
      const controller = new AbortController()
      preview?.abort()
      preview = controller
      set({ opening: true })
      try {
        const [response, source] = await Promise.all([
          api.evaluationCase(job.id, caseId),
          api.preview(caseId, controller.signal),
        ])
        if (controller.signal.aborted || get().page !== "experiments") return
        const id = crypto.randomUUID()
        const states: Record<string, ModelRunState> = {}
        for (const key of job.models) {
          const run = response.runs.find((r) => r.preset === key)
          const item = job.items[`${caseId}/${key}`]
          const model = describe({
            id: key,
            model: job.labels[key],
            configured: models.some((m) => m.id === key && m.configured),
          })
          states[key] = {
            system_prompt: job.config.system_prompt,
            model,
            startedAt: null,
            previous: null,
            status: run ? outcomeOf(run) : item.status,
            result: run ? { run, parser: response.parser, git: response.git } : null,
            error: item.error ?? null,
          }
        }
        const experiment: Experiment = {
          id,
          name: source.doc.file.replace(/\.\w+$/, ""),
          createdAt: job.created_at,
          source: { type: "case", id: caseId, file: source.doc.file },
          answer: source.doc.answer,
          config: job.config,
          git: job.git,
          modelIds: job.models,
          models: states,
          parser: response.parser,
          parserError: null,
          finished: true,
          baselineId: null,
        }
        replaceSource(source)
        set((s) => ({
          experiments: [experiment, ...s.experiments].slice(0, KEEP),
          currentId: id,
          config: job.config,
          promptEdit: null,
          selected: job.models,
          mode: "ai",
          view: "fields",
        }))
      } catch (error) {
        if (!controller.signal.aborted) toast.error(message(error))
      } finally {
        if (preview === controller) {
          preview = null
          set({ opening: false })
        }
      }
    },
    rename: (id, name) => patch(id, (e) => ({ ...e, name })),
    remove: (id) => {
      if (get().currentId === id) replaceSource(null)
      set((s) => ({
        experiments: s.experiments.filter((e) => e.id !== id),
        currentId: s.currentId === id ? null : s.currentId,
      }))
    },
    clearHistory: () => {
      replaceSource(null)
      set({ experiments: [] })
    },
  }
})

useLab.subscribe((s, prev) => {
  if (s.experiments !== prev.experiments) saveHistory(s.experiments)
  if (s.theme !== prev.theme) {
    try {
      localStorage.setItem("workit.reader.theme", s.theme)
    } catch {
      /* current tab only */
    }
  }
})

const current = (s: LabState) => s.experiments.find((e) => e.id === s.currentId) ?? null
export const useCurrent = () => useLab(current)
