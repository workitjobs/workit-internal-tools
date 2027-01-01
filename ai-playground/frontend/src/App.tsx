import { Component, lazy, type ReactNode, Suspense, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Playground } from "@/features/playground/Playground"
import { NavRail } from "@/features/shell/NavRail"
import { TopBar } from "@/features/shell/TopBar"
import { useEvaluationPolling } from "@/store/evaluations"
import { useLab } from "@/store/lab"

const AutoApply = lazy(() => import("./auto/App"))
const Datasets = lazy(() => import("@/features/datasets/Datasets"))

const Experiments = lazy(() => import("@/features/experiments/Experiments"))
const History = lazy(() => import("@/features/history/History"))
const Settings = lazy(() => import("@/features/settings/Settings"))

class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed)
      return (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6">
          <h1 className="text-base font-semibold">This page couldn’t load</h1>
          <p className="text-muted-foreground">Reload the lab to try again.</p>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      )
    return (
      <Suspense
        fallback={
          <p role="status" className="p-6 text-muted-foreground">
            Loading page…
          </p>
        }
      >
        {this.props.children}
      </Suspense>
    )
  }
}

export function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const sync = () => setHash(location.hash)
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [])
  return hash.split("?")[0] === "#auto-apply" ? (
    <PageBoundary>
      <AutoApply />
    </PageBoundary>
  ) : (
    <ResumeApp />
  )
}
function ResumeApp() {
  useEvaluationPolling()
  const { refresh, catalogError, loading } = useLab()
  useEffect(() => {
    void refresh()
  }, [refresh])
  const page = useLab((s) => s.page)
  const theme = useLab((s) => s.theme)
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])
  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-full min-w-[960px] flex-col">
        <TopBar />
        {catalogError && (
          <div role="alert" className="flex items-center justify-center gap-3 bg-bad-tint p-2 text-bad">
            Resume API unavailable. {catalogError}
            <button className="underline" disabled={loading} onClick={refresh}>
              Retry connection
            </button>
          </div>
        )}
        <div className="flex min-h-0 flex-1">
          <NavRail />
          <main className="min-w-0 flex-1 overflow-hidden">
            <PageBoundary key={page}>
              {page === "playground" && <Playground />}
              {page === "datasets" && <Datasets />}

              {page === "experiments" && <Experiments />}
              {page === "history" && <History />}
              {page === "settings" && <Settings />}
            </PageBoundary>
          </main>
        </div>
      </div>
      <Toaster />
    </TooltipProvider>
  )
}
