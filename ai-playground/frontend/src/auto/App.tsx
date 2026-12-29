import { useLab as useReader } from "@/store/lab"
import { useEffect } from "react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/sonner"
import { Button } from "@/components/ui/button"
import { useLab, refresh, poll, isRunning } from "./store/lab"
import { NavRail } from "./features/shell/NavRail"
import { TopBar } from "./features/shell/TopBar"
import Datasets from "./features/datasets/Datasets"
import { ImportDialog } from "./features/datasets/ImportDialog"
import Experiments from "./features/experiments/Experiments"
import History from "./features/history/History"
import { Playground } from "./features/playground/Playground"

export default function AutoApply() {
  const { page, caseId, runId, experimentId, withRules, set, runs, ready, error, openCase } = useLab()
  const theme = useReader((s) => s.theme)
  useEffect(() => {
    if (!ready || !location.hash.startsWith("#auto-apply")) return
    const query = new URLSearchParams({ page })
    if (caseId) query.set("case", caseId)
    if (runId) query.set("run", runId)
    if (experimentId && page === "experiments") query.set("batch", experimentId)
    if (withRules) query.set("rules", "1")
    history.replaceState(null, "", "#auto-apply?" + query)
  }, [ready, page, caseId, runId, experimentId, withRules])
  const busy = runs.some(isRunning)
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])
  useEffect(() => {
    void refresh(true)
  }, [])
  useEffect(() => {
    const timer = setInterval(
      () => {
        void poll(!busy)
      },
      busy ? 450 : 5000,
    )
    return () => clearInterval(timer)
  }, [busy])
  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-full min-w-[960px] flex-col">
        <TopBar />
        {error && (
          <div role="alert" className="bg-bad-tint p-2 text-center text-bad">
            {error}{" "}
            <button className="underline" onClick={() => refresh(true)}>
              Retry connection
            </button>
          </div>
        )}
        <div className="flex min-h-0 flex-1">
          <NavRail />
          <main className="min-w-0 flex-1 overflow-hidden">
            {!ready ? (
              <p className="p-6">Loading saved applications…</p>
            ) : !caseId ? (
              <section className="mx-auto mt-[12vh] max-w-lg space-y-4 p-8">
                <h1 className="text-xl font-semibold">Compare models on a saved application</h1>
                <p className="text-muted-foreground">
                  Import a form and an applicant to get started. Add an answer key to score the results.
                  Replay stays offline and nothing is submitted.
                </p>
                <Button onClick={() => set({ importOpen: true })}>Import tests</Button>
                <p className="text-xs text-muted-foreground">
                  Agents can upload tests through{" "}
                  <a className="underline" href="/auto-apply/tests/schema" target="_blank">
                    the local API schema
                  </a>
                  . See the{" "}
                  <a className="underline" href="/auto-apply/guide" target="_blank">
                    agent guide
                  </a>
                  . Tests and runs last until the server stops.
                </p>
                <ImportDialog onDone={(ids) => openCase(ids[0])} />
              </section>
            ) : page === "playground" ? (
              <Playground />
            ) : page === "datasets" ? (
              <Datasets />
            ) : page === "experiments" ? (
              <Experiments />
            ) : (
              <History />
            )}
          </main>
        </div>
      </div>
      <Toaster />
    </TooltipProvider>
  )
}
