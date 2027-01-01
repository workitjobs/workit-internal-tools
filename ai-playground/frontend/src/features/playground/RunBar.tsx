import { mixedPrompts } from "@/lib/prompts"
import { Play, Plus, Square, X } from "lucide-react"
import { useEffect } from "react"
import { StatusMark, Tip } from "@/components/lab/bits"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { modelFor } from "@/lib/models"
import { blankPrompt } from "@/lib/config"
import { cn } from "@/lib/utils"
import { useCurrent, useLab } from "@/store/lab"
import { Parameters } from "./Parameters"
import { CasePicker } from "./CasePicker"

export function RunBar() {
  const { source, selected, run, cancel, page, opening, models, loading, catalogError, config, set } =
    useLab()
  const current = useCurrent()
  const running = !!current && !current.finished
  const usable = selected.filter((id) => modelFor(id, models, current).configured).length
  const blocked = !source
    ? "Choose a resume first"
    : loading || opening || catalogError
      ? "Waiting for the resume API"
      : selected.length !== usable
        ? "Remove unavailable or changed models"
        : blankPrompt(config)
          ? "Enter a system prompt or discard the edit"
          : null
  const label = !selected.length
    ? "Run parser only"
    : selected.length <= 1
      ? current
        ? "Rerun"
        : "Run"
      : `${current ? "Rerun" : "Compare"} ${selected.length} models`

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === "Enter" &&
        page === "playground" &&
        !blocked &&
        !running &&
        !(e.target as HTMLElement).closest(
          "textarea:not([data-prompt-editor]),input,[role=dialog],[role=menu]",
        ) &&
        !e.repeat
      ) {
        e.preventDefault()
        run()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [run, blocked, page, running])

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b px-2.5 py-1.5">
      <CasePicker />
      <span className="text-xs text-muted-foreground">with</span>
      <ModelPicker />
      {current && mixedPrompts(current) && (
        <span role="status" className="text-xs text-miss">
          Different prompts. Results are not directly comparable.
        </span>
      )}
      <div className="ml-auto flex items-center gap-1.5">
        {config.system_prompt !== null && (
          <Button
            variant="ghost"
            size="xs"
            className="text-brand-ink"
            onClick={() => set({ inspectorOpen: true, inspectorTab: "prompt" })}
          >
            {blankPrompt(config) ? "Empty prompt" : "Edited prompt"}
          </Button>
        )}
        <Parameters />
        {running ? (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            title="Stops waiting. Providers may continue processing."
            onClick={() => cancel()}
          >
            <Square className="size-3 fill-current" />
            Cancel
          </Button>
        ) : (
          <Tip text={blocked ?? "Ctrl or ⌘ + Enter"}>
            <span tabIndex={blocked ? 0 : -1}>
              <Button size="sm" className="h-7 text-xs" disabled={!!blocked} onClick={run}>
                <Play className="size-3 fill-current" />
                {label}
              </Button>
            </span>
          </Tip>
        )}
      </div>
    </div>
  )
}

function ModelPicker() {
  const { selected, toggleModel, models } = useLab()
  const current = useCurrent()

  return (
    <div className="flex flex-wrap items-center gap-1">
      {selected.map((id) => {
        const m = modelFor(id, models, current)
        const status = current?.models[m.id]?.status
        return (
          <span
            key={m.id}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md border pr-0.5 pl-2 text-xs",
              !m.configured && "border-dashed border-miss/60 text-miss",
            )}
          >
            {m.configured ? (
              status && <StatusMark status={status} label={false} />
            ) : (
              <span className="text-meta">Unavailable</span>
            )}
            {m.name}
            <button
              type="button"
              aria-label={`Remove ${m.name}`}
              onClick={() => toggleModel(m.id)}
              className="rounded-sm p-1 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3" />
            </button>
          </span>
        )
      })}
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="xs" className="h-7">
            <Plus />
            {selected.length ? "Models" : "Add models"}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-[70vh] w-80 overflow-auto p-1">
          {models.map((m) => (
            <label
              key={m.id}
              className="flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent"
            >
              <Checkbox
                disabled={!selected.includes(m.id) && (!m.configured || selected.length >= 4)}
                checked={selected.includes(m.id)}
                onCheckedChange={() => toggleModel(m.id)}
                className="mt-0.5"
              />
              <span className="min-w-0 flex-1">
                <span className="block">{m.name}</span>
                <span className="block truncate font-mono text-meta text-muted-foreground">
                  {m.provider} · {m.model}
                </span>
              </span>
              <span className={cn("mt-0.5 text-xs", m.configured ? "text-good" : "text-miss")}>
                {m.configured ? "Configured" : "Missing key"}
              </span>
            </label>
          ))}
          <p className="border-t px-2 pt-1.5 pb-1 text-xs text-muted-foreground">
            {selected.length === models.length ? "All models selected." : "Choose up to four models."} With
            none, only the rule-based parser runs.
          </p>
        </PopoverContent>
      </Popover>
    </div>
  )
}
