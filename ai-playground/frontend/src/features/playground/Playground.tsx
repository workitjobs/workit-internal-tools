import { PanelLeftOpen, PanelRightOpen } from "lucide-react"
import { lazy, Suspense, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { Inspector } from "@/features/inspector/Inspector"
import { useCurrent, useLab } from "@/store/lab"

import { EmptyState } from "./EmptyState"
import { Results } from "./Results"
import { RunBar } from "./RunBar"

const DocumentPane = lazy(() => import("./DocumentPane").then((m) => ({ default: m.DocumentPane })))

export function Playground() {
  const { source, docOpen, inspectorOpen, set } = useLab()
  const current = useCurrent()
  // A resume can be dropped anywhere; without this the browser would leave the lab to open it
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => {
      const file = e.defaultPrevented ? null : e.dataTransfer?.files[0]
      e.preventDefault()
      if (file) void useLab.getState().upload(file)
    }
    window.addEventListener("dragover", over)
    window.addEventListener("drop", drop)
    return () => {
      window.removeEventListener("dragover", over)
      window.removeEventListener("drop", drop)
    }
  }, [])
  if (!source && !current)
    return (
      <div className="flex h-full flex-col">
        <RunBar />
        <EmptyState />
      </div>
    )
  const showDoc = docOpen && !!source
  return (
    <div className="flex h-full flex-col">
      <RunBar />
      <div className="flex min-h-0 flex-1">
        {!showDoc && !!source && (
          <SideTab side="left" label="Resume" onClick={() => set({ docOpen: true })} />
        )}
        <ResizablePanelGroup orientation="horizontal" className="min-w-0 flex-1">
          {showDoc && (
            <>
              <ResizablePanel id="doc" defaultSize="22%" minSize="240px" maxSize="50%">
                <Suspense>
                  <DocumentPane />
                </Suspense>
              </ResizablePanel>
              <ResizableHandle />
            </>
          )}
          <ResizablePanel id="results" minSize="380px">
            <Results />
          </ResizablePanel>
          {inspectorOpen && (
            <>
              <ResizableHandle />
              <ResizablePanel id="inspector" defaultSize="27%" minSize="290px" maxSize="50%">
                <Inspector />
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
        {!inspectorOpen && (
          <SideTab side="right" label="Inspector" onClick={() => set({ inspectorOpen: true })} />
        )}
      </div>
    </div>
  )
}

function SideTab({ side, label, onClick }: { side: "left" | "right"; label: string; onClick: () => void }) {
  const Icon = side === "left" ? PanelLeftOpen : PanelRightOpen
  return (
    <div className={side === "left" ? "border-r bg-muted" : "border-l bg-muted"}>
      <Button
        variant="ghost"
        className="h-auto w-7 flex-col gap-2 rounded-none px-0 py-2.5 text-xs font-normal text-muted-foreground has-[>svg]:px-0"
        onClick={onClick}
        aria-label={`Show ${label.toLowerCase()}`}
      >
        <Icon className="size-4" />
        <span className="[writing-mode:vertical-rl]">{label}</span>
      </Button>
    </div>
  )
}
