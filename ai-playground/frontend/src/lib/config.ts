import type { RunConfig } from "@/types/wire"

/** Null inherits WorkIt's current defaults, including adaptive timeouts. */
export const DEFAULT_CONFIG: RunConfig = {
  temperature: null,
  max_tokens: null,
  timeout: null,
  retries: 0,
  fallback_model: null,
  cache: "fresh",
  system_prompt: null,
}

/** Null uses WorkIt's prompt. An empty edit must never silently use the default. */
export const blankPrompt = (config: RunConfig) => config.system_prompt?.trim() === ""

export function changedSettings(c: RunConfig): string[] {
  const out: string[] = []
  if (c.temperature !== null) out.push(`temperature ${c.temperature}`)
  if (c.max_tokens !== null) out.push(`max ${c.max_tokens} tokens`)
  if (c.timeout !== null) out.push(`timeout ${c.timeout}s`)
  if (c.retries) out.push(`${c.retries} extra ${c.retries === 1 ? "retry" : "retries"}`)
  if (c.fallback_model) out.push(`fallback ${c.fallback_model}`)
  if (c.cache === "cached") out.push("reuse cached replies")
  if (c.system_prompt) out.push("edited prompt")
  return out
}
