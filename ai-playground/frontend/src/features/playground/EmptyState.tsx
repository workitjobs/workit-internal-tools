import { FileUp } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useLab } from "@/store/lab"
import { CaseList, FileInput } from "./CasePicker"

export function EmptyState() {
  const upload = useLab((s) => s.upload)
  const openExperiment = useLab((s) => s.openExperiment)
  const last = useLab((s) => s.experiments[0])
  const [over, setOver] = useState(false)
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto grid max-w-4xl grid-cols-[1fr_1.35fr] gap-6 px-6 py-10">
        <div>
          <h1 className="text-base font-semibold">Pick a resume to read</h1>
          <p className="mt-1 mb-4 text-muted-foreground">
            Upload one, or use a test case to get accuracy scores against its answer key.
          </p>
          <FileInput>
            {(browse) => (
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setOver(true)
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setOver(false)
                  const file = e.dataTransfer.files[0]
                  if (file) void upload(file)
                }}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-lg border border-dashed border-input bg-muted px-4 py-9 text-center",
                  over && "border-primary bg-brand-tint",
                )}
              >
                <FileUp className="size-5 text-muted-foreground" />
                <span>{over ? "Drop to open it" : "Drop a PDF or DOCX here"}</span>
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={browse}>
                  Browse files
                </Button>
                <span className="text-xs text-muted-foreground">
                  Up to 5 MiB. The local API reads the file.
                </span>
              </div>
            )}
          </FileInput>
          {last && (
            <Button
              variant="link"
              size="sm"
              className="mt-2 h-auto px-0 text-xs text-brand-ink"
              onClick={() => openExperiment(last.id)}
            >
              Reopen {last.name}
            </Button>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Model runs send resume text to selected providers. History keeps results in this browser.
          </p>
        </div>
        <div className="overflow-hidden rounded-lg border">
          <CaseList />
        </div>
      </div>
    </div>
  )
}
