import { FlaskConical, Columns3, Database, History, PanelLeft, Settings } from "lucide-react"
import { Tip } from "@/components/lab/bits"
import { cn } from "@/lib/utils"
import { type Page, useLab } from "@/store/lab"

const ITEMS: { page: Page; label: string; icon: typeof Database }[] = [
  { page: "playground", label: "Playground", icon: Columns3 },
  { page: "datasets", label: "Datasets", icon: Database },

  { page: "experiments", label: "Experiments", icon: FlaskConical },
  { page: "history", label: "History", icon: History },
  { page: "settings", label: "Settings", icon: Settings },
]

export function NavRail() {
  const { page, navOpen, go, set } = useLab()
  return <Navigation page={page} navOpen={navOpen} go={go} toggle={() => set({ navOpen: !navOpen })} />
}
export function Navigation({
  page,
  navOpen,
  go,
  toggle,
  auto = false,
}: {
  page: Page
  navOpen: boolean
  go: (page: Page) => void
  toggle: () => void
  auto?: boolean
}) {
  return (
    <nav
      aria-label="Main"
      className={cn("flex shrink-0 flex-col gap-0.5 border-r bg-muted p-1.5", navOpen ? "w-40" : "w-11")}
    >
      {ITEMS.filter((item) => !auto || item.page !== "settings").map(({ page: p, label, icon: Icon }) => {
        const button = (
          <button
            key={p}
            type="button"
            onClick={() => go(p)}
            aria-current={page === p ? "page" : undefined}
            aria-label={label}
            className={cn(
              "relative flex h-8 items-center gap-2 rounded-md px-2 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              page === p && "bg-accent font-medium text-brand-ink hover:text-brand-ink",
            )}
          >
            <Icon className="size-4 shrink-0" />
            {navOpen && label}
          </button>
        )
        return navOpen ? (
          button
        ) : (
          <Tip key={p} text={label} side="right">
            {button}
          </Tip>
        )
      })}
      <button
        type="button"
        onClick={toggle}
        aria-label={navOpen ? "Collapse navigation" : "Expand navigation"}
        className="mt-auto flex h-8 items-center gap-2 rounded-md px-2 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <PanelLeft className="size-4 shrink-0" />
        {navOpen && "Collapse"}
      </button>
    </nav>
  )
}
