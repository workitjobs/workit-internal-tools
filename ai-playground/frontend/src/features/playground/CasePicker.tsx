import { ChevronsUpDown, FileText, FileUp, KeyRound } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { fmtPct, pct } from "@/lib/format"
import { cn } from "@/lib/utils"
import { useEvaluations } from "@/store/evaluations"
import { useLab } from "@/store/lab"

/** Best observed AI accuracy, including dataset jobs. Ignore all parser fallbacks. */
export function useLastScores(): Record<string, number> {
  const jobs = useEvaluations((s) => s.evaluations)
  const experiments = useLab((s) => s.experiments)
  return useMemo(() => {
    const out: Record<string, number> = {}
    const take = (id: string, v: number | null) => v !== null && (out[id] = Math.max(out[id] ?? 0, v))
    for (const e of experiments)
      if (e.source.type === "case")
        for (const m of Object.values(e.models))
          if (m.status === "completed") take(e.source.id, pct(m.result?.run.ai?.score))
    for (const job of jobs)
      for (const item of Object.values(job.items))
        if (item.status === "completed") take(item.case, pct(item.ai))
    return out
  }, [experiments, jobs])
}

export function FileInput({ children }: { children: (open: () => void) => React.ReactNode }) {
  const ref = useRef<HTMLInputElement>(null)
  const upload = useLab((s) => s.upload)
  return (
    <>
      {children(() => ref.current?.click())}
      <input
        ref={ref}
        type="file"
        accept=".pdf,.docx"
        className="hidden"
        aria-label="Upload a resume"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (file) void upload(file)
        }}
      />
    </>
  )
}

export function CaseList({ onPick, className }: { onPick?: () => void; className?: string }) {
  const { source, pickCase, cases, tests, loading, refresh } = useLab()
  const scores = useLastScores()
  const row = (id: string) => (
    <CommandItem
      key={id}
      value={id + " " + (tests[id] ?? "")}
      className="gap-2 py-1"
      onSelect={() => {
        pickCase(id)
        onPick?.()
      }}
    >
      <FileText className="size-3.5" />
      <span
        className={cn(
          "min-w-0 truncate font-mono text-xs",
          source?.type === "case" && source.doc.id === id && "font-semibold text-brand-ink",
        )}
      >
        {tests[id] ?? id}
      </span>

      {tests[id] && (
        <span className="text-meta text-muted-foreground" title={id}>
          {id.slice(-6)}
        </span>
      )}
      <span className="ml-auto w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
        {scores[id] !== undefined ? `Best ${fmtPct(scores[id])}` : "—"}
      </span>
    </CommandItem>
  )
  return (
    <Command className={className}>
      <div className="flex items-center gap-2 pr-2 [&>*:first-child]:flex-1">
        <CommandInput placeholder="Search test cases" />
        <Button size="xs" variant="ghost" disabled={loading} onClick={refresh}>
          Refresh
        </Button>
      </div>
      <CommandList className="max-h-[min(55vh,600px)]">
        <CommandEmpty>{loading ? "Loading cases…" : "No matching test cases."}</CommandEmpty>
        {Object.keys(tests).length > 0 && (
          <CommandGroup heading="Session tests with supplied keys">
            {Object.keys(tests).map(row)}
          </CommandGroup>
        )}
        <CommandGroup heading="Resume test cases with answer keys">
          {cases.filter((id) => !tests[id]).map(row)}
        </CommandGroup>
      </CommandList>
    </Command>
  )
}

export function CasePicker() {
  const [open, setOpen] = useState(false)
  const source = useLab((s) => s.source)
  const opening = useLab((s) => s.opening)
  const file = opening ? "Opening…" : source?.doc.file
  return (
    <FileInput>
      {(browse) => (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="h-7 min-w-52 max-w-80 justify-start gap-1.5 px-2 text-xs shadow-none"
            >
              <FileText className="size-3.5 text-muted-foreground" />
              <span className={cn("truncate", file && "font-mono")}>{file ?? "Choose a resume"}</span>
              {source?.type === "case" && (
                <KeyRound className="size-3 text-good" aria-label="Has an answer key" />
              )}
              <ChevronsUpDown className="size-3 text-muted-foreground" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[460px] p-0">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                browse()
              }}
              className="flex w-full items-center gap-2 border-b px-3 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent"
            >
              <FileUp className="size-3.5 text-muted-foreground" />
              Upload a PDF or DOCX
              <span className="ml-auto text-xs text-muted-foreground">Up to 5 MiB</span>
            </button>
            <CaseList onPick={() => setOpen(false)} />
          </PopoverContent>
        </Popover>
      )}
    </FileInput>
  )
}
