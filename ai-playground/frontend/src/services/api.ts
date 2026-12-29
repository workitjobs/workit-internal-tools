import type { Evaluation, LabModel, ModelResult, Source } from "@/types/lab"
import type { RunConfig, Prompt, CatalogModel, CatalogResponse, CompareResponse, Preview } from "@/types/wire"

export class LabError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...init })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new LabError(
      typeof body?.detail === "string" ? body.detail : `Resume API returned ${response.status}.`,
    )
  }
  if (response.status === 204) return undefined as T
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new LabError("Expected JSON from the local resume API. Check the backend connection.")
  }
  return response.json()
}

export function describe(m: CatalogModel): LabModel {
  const provider = m.id === "gemini" ? "Google AI" : m.id.startsWith("gpt-oss-") ? "Groq" : m.id
  const name = m.model
    .replace(/^openai\//, "")
    .replace(/^gpt-oss-(\d+)b$/, "GPT-OSS $1B")
    .replace(/^gemini-(.+)-flash-lite$/, "Gemini $1 Flash Lite")
  return { ...m, provider, name }
}

function inputForm(source: Source, config?: RunConfig) {
  const form = new FormData()
  if (source.type === "case") form.set("case", source.doc.id)
  else form.set("document", source.original)
  if (config) form.set("config", JSON.stringify(config))
  return form
}

async function compare(source: Source, signal: AbortSignal, modelId?: string, config?: RunConfig) {
  const form = inputForm(source, config)
  if (modelId) form.set("models", modelId)
  return request<CompareResponse>("/resume/compare", { method: "POST", body: form, signal })
}

// Reopening the same upload can reconnect local results without storing a copy
// of the resume or guessing from its filename. The ID never leaves the browser.
async function uploadId(input: File) {
  const digest = await crypto.subtle.digest("SHA-256", await input.arrayBuffer())
  return "upload-" + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}

export const api = {
  catalog: () => request<CatalogResponse>("/resume"),
  runParser: (source: Source, signal: AbortSignal) => compare(source, signal),
  prompt: (source: Source, config: RunConfig, signal: AbortSignal) =>
    request<Prompt>("/resume/prompt", { method: "POST", body: inputForm(source, config), signal }),
  clearCache: () => request<void>("/resume/cache", { method: "DELETE" }),
  evaluations: () => request<Evaluation[]>("/resume/evaluations"),
  startEvaluation: (cases: string[], models: string[], config: RunConfig) =>
    request<Evaluation>("/resume/evaluations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cases, models, config }),
    }),
  updateEvaluation: (id: string, action: "retry" | "cancel") =>
    request<Evaluation>(`/resume/evaluations/${encodeURIComponent(id)}/${action}`, { method: "POST" }),
  removeEvaluation: (id: string) =>
    request<void>(`/resume/evaluations/${encodeURIComponent(id)}`, { method: "DELETE" }),
  evaluationCase: (id: string, caseId: string) =>
    request<CompareResponse>(
      `/resume/evaluations/${encodeURIComponent(id)}/cases/${encodeURIComponent(caseId)}`,
    ),
  async runModel(
    source: Source,
    model: LabModel,
    signal: AbortSignal,
    config: RunConfig,
  ): Promise<ModelResult> {
    const { parser, runs, git } = await compare(source, signal, model.id, config)
    const run = runs.find((r) => r.preset === model.id)
    if (!run || run.model !== model.model)
      throw new LabError("Model configuration changed. Refresh the catalog.")
    if (!run.fallback && !run.ai) throw new LabError("The server returned no AI reading.")
    return { parser, run, git }
  },
  async preview(input: string | File, signal: AbortSignal): Promise<Source> {
    const body = new FormData()
    if (typeof input === "string") body.set("case", input)
    else {
      if (!/\.(pdf|docx)$/i.test(input.name)) throw new LabError("Choose a PDF or DOCX file.")
      if (input.size > 5 * 1024 * 1024) throw new LabError("This file is over the 5 MiB limit.")
      body.set("document", input)
    }
    const preview = await request<Preview>("/resume/preview", { method: "POST", body, signal })
    if (typeof input === "string") {
      const url = `/resume/cases/${encodeURIComponent(input)}/document`
      return { type: "case", doc: { ...preview, id: input, url } }
    }
    return {
      type: "upload",
      doc: { ...preview, id: await uploadId(input), url: URL.createObjectURL(input) },
      original: input,
    }
  },
}
