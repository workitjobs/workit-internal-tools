import { DEFAULT_CONFIG } from "@/lib/config"
import { toast } from "sonner"
import type { Experiment } from "@/types/lab"

const KEY = "workit.reader.history.v1"
export const KEEP = 20

export function loadHistory(): Experiment[] {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    if (Array.isArray(data))
      return data
        .filter((e) => e?.finished && e.models && e.source && e.modelIds)
        .map((e) => {
          const entry: Experiment = { config: DEFAULT_CONFIG, git: null, ...e }
          for (const state of Object.values(entry.models)) {
            if (state.system_prompt === undefined) state.system_prompt = entry.config.system_prompt
            if (state.previous && state.previousPrompt === undefined)
              state.previousPrompt = entry.config.system_prompt
          }
          return entry
        })
        .slice(0, KEEP)
  } catch {
    // History is optional when storage is blocked.
  }
  return []
}

export function saveHistory(experiments: Experiment[]) {
  // A column rerun updates an existing experiment in place. Keep its last
  // finished snapshot on disk until the new attempt settles, even on reload.
  const saved = experiments.some((e) => !e.finished) ? loadHistory() : []
  const finished = experiments.flatMap((e) => (e.finished ? [e] : saved.filter((old) => old.id === e.id)))
  try {
    if (!finished.length) localStorage.removeItem(KEY)
    else
      localStorage.setItem(
        KEY,
        JSON.stringify(finished, (key, value) => (key === "prompt" ? undefined : value)),
      )
  } catch {
    toast.warning("History could not be saved. Browser storage may be full or blocked.", { id: "storage" })
  }
}
