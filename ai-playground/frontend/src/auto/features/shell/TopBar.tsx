import { Keyboard } from "lucide-react"
import { LabHeader } from "@/features/shell/TopBar"
import { Tip } from "@/auto/components/lab/bits"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useLab } from "@/auto/store/lab"

const KEYS: [string, string][] = [
  ["J / K", "Next or previous question in the current filter"],
  ["H / L", "Previous or next column"],
  ["1 – 4", "All, Differences, Critical, Needs you"],
  ["F", "Show or hide the form"],
  ["I", "Show or hide the inspector"],
  ["Space", "Pause or resume a run"],
  ["N", "Step to the next finished question"],
  ["Ctrl or ⌘ + Enter", "Run"],
]

export function TopBar() {
  const { set, helpOpen } = useLab()
  return (
    <LabHeader auto onHome={() => set({ page: "playground" })}>
      <span className="text-xs text-muted-foreground">Offline form replay</span>
      <Tip text="Keyboard shortcuts (?)">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Keyboard shortcuts"
          onClick={() => set({ helpOpen: true })}
        >
          <Keyboard className="size-4" />
        </Button>
      </Tip>
      <Dialog open={helpOpen} onOpenChange={(v) => set({ helpOpen: v })}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription className="sr-only">Keys that work in the playground</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[130px_1fr] gap-y-2">
            {KEYS.map(([k, what]) => (
              <div key={k} className="contents">
                <dt className="font-mono text-xs leading-5">{k}</dt>
                <dd className="text-muted-foreground">{what}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </LabHeader>
  )
}
