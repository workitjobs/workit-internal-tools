import { useEffect } from "react"
import { toast } from "sonner"
import { create } from "zustand"
import { api } from "@/services"
import { blankPrompt } from "@/lib/config"
import type { Evaluation } from "@/types/lab"
import { useLab } from "./lab"

const STORAGE = "workit.reader.evaluations.v1"
const KEEP = 8

function load(): Evaluation[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? "[]")
    return Array.isArray(saved)
      ? saved.filter((job) => job?.items && job.id && job.state !== "running").slice(0, KEEP)
      : []
  } catch {
    return []
  }
}

interface EvaluationState {
  evaluations: Evaluation[]
  live: string[]
  evalId: string | null
  pending: boolean
  error: string | null
  refresh: () => Promise<void>
  start: (cases: string[], models: string[]) => Promise<void>
  action: (id: string, action: "retry" | "cancel" | "delete") => Promise<void>
  select: (id: string) => void
}

const message = (error: unknown) => (error instanceof Error ? error.message : "Could not update evaluations.")

export const useEvaluations = create<EvaluationState>((set, get) => {
  // Discard a poll started before a job update. Never retry a POST automatically.
  let revision = 0
  function save(evaluations: Evaluation[]) {
    const recent = evaluations.slice(0, KEEP)
    set({ evaluations: recent })
    try {
      localStorage.setItem(STORAGE, JSON.stringify(recent.filter((e) => e.state !== "running")))
    } catch {
      toast.warning("Could not save evaluation history.", { id: "eval-history" })
    }
  }
  function changed(job: Evaluation) {
    revision++
    save([job, ...get().evaluations.filter((e) => e.id !== job.id)])
    set({ evalId: job.id, live: [job.id, ...get().live.filter((id) => id !== job.id)], error: null })
  }
  return {
    evaluations: load(),
    live: [],
    evalId: null,
    pending: false,
    error: null,
    select: (evalId) => set({ evalId }),
    refresh: async () => {
      if (get().pending) return
      const current = ++revision
      try {
        const jobs = await api.evaluations()
        if (current !== revision) return
        const live = jobs.map((job) => job.id)
        const old = get().evaluations.filter((e) => !live.includes(e.id) && e.state !== "running")
        save([...jobs, ...old])
        set({ live, error: null })
      } catch (error) {
        if (current === revision) set({ error: message(error) })
      }
    },
    start: async (cases, models) => {
      const { config } = useLab.getState()
      if (get().pending || blankPrompt(config)) return
      revision++
      set({ pending: true })
      try {
        changed(await api.startEvaluation(cases, models, config))
        useLab.getState().go("experiments")
      } catch (error) {
        toast.error(message(error))
      } finally {
        set({ pending: false })
      }
    },
    action: async (id, action) => {
      if (get().pending) return
      revision++
      set({ pending: true })
      try {
        if (action === "delete") {
          if (get().live.includes(id)) await api.removeEvaluation(id)
          save(get().evaluations.filter((e) => e.id !== id))
          set({ evalId: null, live: get().live.filter((x) => x !== id) })
        } else changed(await api.updateEvaluation(id, action))
      } catch (error) {
        toast.error(message(error))
      } finally {
        set({ pending: false })
      }
    },
  }
})

export function useEvaluationPolling() {
  const refresh = useEvaluations((s) => s.refresh)
  const running = useEvaluations((s) => s.evaluations.some((e) => e.state === "running"))
  const watching = useLab((s) => s.page === "experiments" || s.page === "datasets")
  useEffect(() => {
    let disposed = false
    let timer: number | undefined
    const poll = async () => {
      await refresh()
      if (!disposed && (running || watching)) timer = window.setTimeout(poll, running ? 750 : 6000)
    }
    void poll()
    return () => {
      disposed = true
      window.clearTimeout(timer)
    }
  }, [refresh, running, watching])
}
