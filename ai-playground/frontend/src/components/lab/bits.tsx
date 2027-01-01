import { sourceParts, type SourceQuery } from "@/lib/source"
import {
  Check,
  CircleDashed,
  CircleSlash,
  Clock,
  LoaderCircle,
  Minus,
  Plus,
  TriangleAlert,
  X,
} from "lucide-react"
import type { ReactNode } from "react"
import { toast } from "sonner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { CellStatus } from "@/lib/compare"
import { STATUS_TEXT } from "@/lib/outcome"
import { cn } from "@/lib/utils"
import type { RunStatus } from "@/types/lab"

export function Tip({
  text,
  children,
  side,
}: {
  text: ReactNode
  children: ReactNode
  side?: "top" | "right" | "bottom" | "left"
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} className="max-w-72">
        {text}
      </TooltipContent>
    </Tooltip>
  )
}

const RUN_ICON: Record<RunStatus, [typeof Check, string]> = {
  waiting: [CircleDashed, "text-muted-foreground"],
  running: [LoaderCircle, "text-brand-ink animate-spin"],
  completed: [Check, "text-good"],
  failed: [X, "text-bad"],
  timed_out: [Clock, "text-bad"],
  parser_fallback: [TriangleAlert, "text-bad"],
  canceled: [CircleSlash, "text-muted-foreground"],
}
export function StatusMark({
  status,
  label = true,
  className,
}: {
  status: RunStatus
  label?: boolean
  className?: string
}) {
  const [Icon, color] = RUN_ICON[status]
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs whitespace-nowrap", className)}>
      <Icon
        className={cn("size-3.5 shrink-0", color)}
        aria-hidden={label}
        aria-label={label ? undefined : STATUS_TEXT[status]}
      />
      {label && STATUS_TEXT[status]}
    </span>
  )
}

export const CELL: Record<
  Exclude<CellStatus, "blank" | "none">,
  { icon: typeof Check; label: string; text: string; tint: string }
> = {
  correct: { icon: Check, label: "Correct", text: "text-good", tint: "" },
  agree: { icon: Check, label: "All agree", text: "text-muted-foreground", tint: "" },
  missing: { icon: Minus, label: "Missing", text: "text-miss", tint: "bg-miss-tint" },
  incorrect: { icon: X, label: "Incorrect", text: "text-bad", tint: "bg-bad-tint" },
  extra: { icon: Plus, label: "Extra", text: "text-extra", tint: "bg-extra-tint" },
  differs: { icon: Minus, label: "Models disagree", text: "text-extra", tint: "bg-extra-tint" },
}

export function Count({ status, n, label }: { status: keyof typeof CELL; n: number; label: string }) {
  const { icon: Icon, text } = CELL[status]
  return (
    <span className={cn("inline-flex items-center gap-0.5 tabular-nums", n ? text : "text-muted-foreground")}>
      <Icon className="size-3" aria-hidden />
      {n} {label}
    </span>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; hint?: string }[]
  label: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex h-7 shrink-0 items-center rounded-md bg-secondary p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-6 rounded-[5px] px-2 text-xs whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            value === o.value && "bg-background font-medium text-foreground shadow-xs dark:bg-accent",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.error("The browser blocked the clipboard.")
  }
}
export function downloadJson(value: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }))
  const a = Object.assign(document.createElement("a"), { href: url, download: "workit-lab-" + name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Text with every occurrence of `find` marked. */
export function Marked({ text, find }: { text: string; find: SourceQuery | null }) {
  if (!find) return <>{text}</>
  return <>{sourceParts(text, find).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>
}
