import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useLab } from "@/store/lab"
import type { InspectorTab } from "@/types/lab"
import { FieldTab } from "./FieldTab"
import { PromptTab } from "./PromptTab"
import { TraceTab } from "./TraceTab"

const TABS: [InspectorTab, string][] = [
  ["field", "Field"],
  ["prompt", "Prompt"],
  ["trace", "Trace"],
]

export function Inspector() {
  const { inspectorTab, set } = useLab()
  return (
    <aside aria-label="Inspector" className="flex h-full min-w-0 flex-col">
      <div className="flex h-9 shrink-0 items-center border-b px-1.5">
        <div role="tablist" aria-label="Inspector" className="flex h-full">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={inspectorTab === id}
              onClick={() => set({ inspectorTab: id })}
              className={cn(
                "border-b-2 border-transparent px-2 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                inspectorTab === id && "border-primary font-medium text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          aria-label="Close inspector"
          onClick={() => set({ inspectorOpen: false })}
        >
          <X className="size-4" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {inspectorTab === "field" && <FieldTab />}
        {inspectorTab === "prompt" && <PromptTab />}
        {inspectorTab === "trace" && <TraceTab />}
      </div>
    </aside>
  )
}
