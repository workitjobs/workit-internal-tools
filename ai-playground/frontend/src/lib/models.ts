import type { Experiment, LabModel } from "@/types/lab"

/** A Scout slot can point at a different model after restarting WorkIt. */
export function modelFor(id: string, catalog: LabModel[], experiment: Experiment | null): LabModel {
  const saved = experiment?.models[id]?.model
  const live = catalog.find((m) => m.id === id)
  if (saved) return { ...saved, configured: !!live?.configured && live.model === saved.model }
  return live ?? { id, model: id, name: id, provider: id, configured: false }
}

export function available(id: string, catalog: LabModel[], experiment: Experiment | null) {
  const model = modelFor(id, catalog, experiment)
  return model.configured ? model : null
}
