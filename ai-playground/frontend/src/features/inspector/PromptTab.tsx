import { ChevronDown, ChevronRight, Copy, Pencil, Play, RotateCcw } from "lucide-react"
import { type ReactNode, useState, useEffect } from "react"
import { Segmented, copyText } from "@/components/lab/bits"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { blankPrompt } from "@/lib/config"
import { fmtInt } from "@/lib/format"
import type { Prompt } from "@/types/wire"
import { api } from "@/services"

import { useCurrent, useLab } from "@/store/lab"

function Part({
  title,
  note,
  copy,
  open: start = false,
  children,
  actions,
}: {
  title: string
  note?: string
  copy: string
  open?: boolean
  children: ReactNode
  actions?: ReactNode
}) {
  const [open, setOpen] = useState(start)
  return (
    <section className="border-b">
      <div className="flex h-8 items-center gap-1 pr-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-full min-w-0 flex-1 items-center gap-1 px-1.5 text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          {open ? (
            <ChevronDown className="size-3.5 shrink-0" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0" />
          )}
          <span className="whitespace-nowrap">{title}</span>
          {note && <span className="truncate text-xs font-normal text-muted-foreground">{note}</span>}
        </button>
        {actions}
        <Button
          variant="ghost"
          size="icon-xs"
          title={`Copy ${title.toLowerCase()}`}
          aria-label={`Copy ${title.toLowerCase()}`}
          onClick={() => copyText(copy, title)}
        >
          <Copy />
        </Button>
      </div>
      {open && children}
    </section>
  )
}

const Block = ({ children }: { children: string }) => (
  <pre className="max-h-96 overflow-auto bg-muted px-3 py-2 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
    {children}
  </pre>
)

export function PromptTab() {
  const { source, config, setConfig, run, selected, inspectModel, opening, promptEdit, set } = useLab()
  const current = useCurrent()
  const draft = promptEdit ? (config.system_prompt ?? promptEdit.initial) : null
  const [preview, setPreview] = useState<Prompt | null>(null)
  const [error, setError] = useState("")
  const [which, setWhich] = useState<"next" | "sent">("next")
  const id = selected.find((id) => id === inspectModel) ?? selected[0]
  const last = current?.models[id]?.result?.run
  const captured = last?.prompt
  const sent = !promptEdit && !!captured && which === "sent"
  const prompt = sent ? captured : preview
  const system = draft ?? prompt?.system
  useEffect(() => {
    setError("")
    setPreview(null)
    if (!source || blankPrompt(config)) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api.prompt(source, config, controller.signal).then(
        (value) => {
          if (!controller.signal.aborted) setPreview(value)
        },
        (e) => {
          if (!controller.signal.aborted) setError(e.message)
        },
      )
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [source, config])
  if (!source)
    return (
      <p className="p-3 text-muted-foreground">
        Open a resume to inspect its prompt. User messages are omitted from local history.
      </p>
    )
  const edited = config.system_prompt !== null
  const params = JSON.stringify(prompt?.parameters, null, 2)
  const schema = JSON.stringify(prompt?.schema, null, 2)
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
        {captured && draft === null ? (
          <Segmented
            label="Prompt version"
            value={sent ? "sent" : "next"}
            onChange={setWhich}
            options={[
              { value: "next", label: "Next run" },
              { value: "sent", label: last.cached ? "Cached input" : "Last sent" },
            ]}
          />
        ) : (
          <span>Prompt for the next run</span>
        )}
        {prompt && (
          <Button
            variant="ghost"
            size="xs"
            className="ml-auto text-foreground"
            onClick={() => copyText(`${prompt.system}\n\n${prompt.user}`, "Prompt")}
          >
            <Copy />
            Copy all
          </Button>
        )}
      </div>
      {sent && (
        <p className="p-2 text-xs text-muted-foreground">
          {current?.models[id]?.model.name} · {last.cached ? "Reused from cache" : "After WorkIt masking"}
        </p>
      )}
      {system !== undefined && (
        <Part
          title="System prompt"
          note={`${fmtInt(system.length)} characters`}
          copy={system}
          open
          actions={
            !sent &&
            draft === null && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => set({ promptEdit: { original: config.system_prompt, initial: system } })}
              >
                <Pencil />
                Edit
              </Button>
            )
          }
        >
          {!promptEdit ? (
            <>
              {edited && !sent && (
                <div className="flex items-center gap-2 bg-brand-tint px-3 py-1.5 text-xs">
                  Using your edit
                  <Button
                    variant="outline"
                    size="xs"
                    className="ml-auto"
                    onClick={() => setConfig({ system_prompt: null })}
                  >
                    <RotateCcw />
                    Restore WorkIt's
                  </Button>
                </div>
              )}
              <Block>{system}</Block>
            </>
          ) : (
            <div className="space-y-2 p-2">
              <Textarea
                aria-label="System prompt"
                data-prompt-editor
                aria-invalid={blankPrompt(config)}
                value={system}
                onChange={(e) => setConfig({ system_prompt: e.target.value })}
                maxLength={32768}
                className="h-80 resize-y font-mono text-xs leading-relaxed md:text-xs"
              />
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="xs"
                  disabled={
                    blankPrompt(config) || !selected.length || opening || (!!current && !current.finished)
                  }
                  onClick={() => {
                    set({ promptEdit: null })
                    run()
                  }}
                >
                  <Play className="fill-current" />
                  Rerun with this prompt
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={blankPrompt(config)}
                  onClick={() => set({ promptEdit: null })}
                >
                  Done
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    set({
                      promptEdit: null,
                      config: { ...config, system_prompt: promptEdit.original },
                    })
                  }
                >
                  Discard edit
                </Button>
              </div>
              {blankPrompt(config) && (
                <p role="alert" className="text-xs text-bad">
                  Enter a system prompt or discard the edit.
                </p>
              )}
            </div>
          )}
        </Part>
      )}
      {!prompt ? (
        !blankPrompt(config) && (
          <p className="p-3 text-muted-foreground">{error || "Preparing the prompt…"}</p>
        )
      ) : (
        <>
          <Part title="User prompt" note="After identity masking" copy={prompt.user} open>
            {source.type === "upload" && (
              <p className="px-3 py-2 text-xs text-miss">
                Plain uploads have no identity record. Names may remain.
              </p>
            )}
            <Block>{prompt.user}</Block>
          </Part>
          <Part title="Extracted text" note="Before masking" copy={source.doc.text}>
            <Block>{source.doc.text}</Block>
          </Part>
          <Part title="Response schema" note="ModelReading" copy={schema}>
            <Block>{schema}</Block>
          </Part>
          <Part title="Model parameters" copy={params}>
            <Block>{params}</Block>
          </Part>
        </>
      )}
    </div>
  )
}
