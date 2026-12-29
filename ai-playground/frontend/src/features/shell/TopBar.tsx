import {
  GitBranch,
  ChevronDown,
  FileText,
  KeyRound,
  Moon,
  PenLine,
  SquareMousePointer,
  Sun,
} from "lucide-react"
import { Tip } from "@/components/lab/bits"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useLab } from "@/store/lab"
const SOON = [
  { name: "Resume Tailor", icon: PenLine },
  { name: "Keyword Extractor", icon: KeyRound },
]

export function TopBar() {
  const { git, loading, catalogError, go } = useLab()
  return (
    <LabHeader onHome={() => go("playground")}>
      {git && (
        <Tip text="WorkIt checkout when the API started. Restart after Python changes.">
          <span
            tabIndex={0}
            className="flex max-w-80 items-center gap-1.5 truncate border-r pr-3 font-mono text-xs text-muted-foreground"
          >
            <GitBranch className="size-3.5 shrink-0" />
            <span className="truncate">{git.branch}</span>
            {git.commit}
            {git.dirty && <span className="text-miss">uncommitted</span>}
          </span>
        </Tip>
      )}
      <span role="status" className="flex items-center gap-1.5 px-2 text-xs text-muted-foreground">
        <span
          className={
            catalogError
              ? "size-1.5 rounded-full bg-bad"
              : loading
                ? "size-1.5 rounded-full bg-muted-foreground"
                : "size-1.5 rounded-full bg-good"
          }
        />
        {catalogError ? "Disconnected" : loading ? "Connecting…" : "Local API"}
      </span>
    </LabHeader>
  )
}
export function LabHeader({
  auto = false,
  onHome,
  children,
}: {
  auto?: boolean
  onHome: () => void
  children: React.ReactNode
}) {
  const { theme, set } = useLab()
  const Icon = auto ? SquareMousePointer : FileText
  const active = <span className="ml-auto text-xs text-good">Active</span>
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b bg-muted px-2.5">
      <img src="/icon.svg" alt="" className="size-5" />
      <span className="font-semibold">WorkIt AI Lab</span>
      <span className="text-input" aria-hidden>
        /
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="xs" className="text-sm">
            <Icon />
            {auto ? "Auto Apply" : "Resume Reader"}
            <ChevronDown className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuItem
            onSelect={() => {
              if (auto) location.hash = ""
              else onHome()
            }}
          >
            <FileText />
            Resume Reader{!auto && active}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              if (auto) onHome()
              else location.hash = "auto-apply"
            }}
          >
            <SquareMousePointer /> Auto Apply{auto && active}
          </DropdownMenuItem>
          {SOON.map(({ name, icon: Icon }) => (
            <DropdownMenuItem key={name} disabled>
              <Icon />
              {name}
              <span className="ml-auto text-xs">Planned</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="ml-auto flex items-center gap-1.5">
        {children}
        <Tip text={theme === "dark" ? "Switch to light" : "Switch to dark"}>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Toggle theme"
            onClick={() => set({ theme: theme === "dark" ? "light" : "dark" })}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </Tip>
      </div>
    </header>
  )
}
