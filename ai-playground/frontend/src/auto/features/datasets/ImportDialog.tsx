import { FileUp } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { copyText } from "@/auto/components/lab/bits"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { plural } from "@/lib/format"
import { EXAMPLE_INVALID, EXAMPLE_VALID, parseBundle } from "@/auto/lib/importTests"
import { listApplicants, listCases } from "@/auto/services/lab"
import { useLab } from "@/auto/store/lab"

export function ImportDialog({ onDone }: { onDone: (ids: string[]) => void }) {
  const { importOpen, importTests, set } = useLab()
  const [text, setText] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const result = useMemo(
    () =>
      text.trim() && importOpen
        ? parseBundle(text, { applicants: listApplicants(), applications: listCases().map((c) => c.id) })
        : null,
    [text, importOpen],
  )
  const read = async (file?: File) => {
    if (!file) return
    if (file.size > 1_000_000) return toast.error("That file is over 1 MB.")
    setText(await file.text())
  }
  const save = async () => {
    if (!result?.ok) return
    const { applications } = result.bundle
    if (!(await importTests(result.bundle))) return
    onDone(applications.map((a) => a.id))
    toast.success(`${plural(applications.length, "application")} added`)
    setText("")
    set({ importOpen: false })
  }
  return (
    <Dialog open={importOpen} onOpenChange={(v) => set({ importOpen: v })}>
      <DialogContent
        className="sm:max-w-2xl"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void read(e.dataTransfer.files[0])
        }}
      >
        <DialogHeader>
          <DialogTitle>Import tests</DialogTitle>
          <DialogDescription>
            Ask any AI agent to write test applications and answer keys in this format, then paste them or
            drop the file here. The server checks the format. Review the answers before scoring.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="xs" onClick={() => input.current?.click()}>
            <FileUp />
            Choose a file
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setText(EXAMPLE_VALID)}>
            Valid example
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setText(EXAMPLE_INVALID)}>
            Example with errors
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="ml-auto"
            onClick={() => copyText(EXAMPLE_VALID, "Example")}
          >
            Copy example for your agent
          </Button>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              void read(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </div>
        <Textarea
          aria-label="Test JSON"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste JSON"
          className="field-sizing-fixed h-64 resize-none font-mono text-xs"
        />
        <div role="status" className="max-h-40 min-h-5 overflow-auto">
          {result?.ok && (
            <p className="text-good">
              Ready to add {plural(result.bundle.applications.length, "application")},{" "}
              {Object.keys(result.bundle.keys).length} with an answer key. No model runs until you start a
              comparison. Check the evidence for each applicant.
            </p>
          )}
          {result && !result.ok && (
            <>
              <p className="font-medium text-bad">
                {plural(result.errors.length, "problem")} to fix before this can be added
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {result.errors.map((e) => (
                  <li key={e} className="break-words">
                    {e}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => set({ importOpen: false })}>
            Cancel
          </Button>
          <Button size="sm" disabled={!result?.ok} onClick={save}>
            Add to datasets
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
