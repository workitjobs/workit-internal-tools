import type { Experiment, ModelRunState } from "@/types/lab"

export const displayedPrompt = (state: ModelRunState) =>
  state.previous && !state.result && state.status !== "running" ? state.previousPrompt : state.system_prompt

export function mixedPrompts(experiment: Experiment) {
  const states = Object.values(experiment.models)
  return new Set(states.map(displayedPrompt)).size > 1
}
