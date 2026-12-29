import { Check, CircleAlert, Cog, Minus, Save, Sparkles, UserRound, X } from "lucide-react"
import type { ReactNode } from "react"
import { toast } from "sonner"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { CAUSE, type Cause, type Verdict } from "@/auto/lib/score"
import type { RowResult } from "@/auto/types"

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

export const TONE: Record<Verdict["tone"], { icon: typeof Check; text: string; tint: string }> = {
  good: { icon: Check, text: "text-good", tint: "" },
  warn: { icon: CircleAlert, text: "text-miss", tint: "bg-miss-tint" },
  bad: { icon: X, text: "text-bad", tint: "bg-bad-tint" },
  plain: { icon: Minus, text: "text-muted-foreground", tint: "" },
}
export function ToneIcon({ tone, className }: { tone: Verdict["tone"]; className?: string }) {
  const { icon: Icon, text } = TONE[tone]
  return <Icon className={cn("size-3.5 shrink-0", text, className)} aria-hidden />
}

/** Who caused a problem. The words carry it, so it never rests on colour. */
export function CauseTag({ cause }: { cause: Cause }) {
  return (
    <Tip text={CAUSE[cause].hint}>
      <span className="inline-flex shrink-0 items-center rounded-[4px] border border-current/30 px-1 text-meta font-medium">
        {CAUSE[cause].label}
      </span>
    </Tip>
  )
}

export const BY: Record<RowResult["by"], { icon: typeof Cog; label: string }> = {
  rules: { icon: Cog, label: "Rules" },
  model: { icon: Sparkles, label: "Model" },
  saved: { icon: Save, label: "Saved answer" },
  none: { icon: UserRound, label: "Needs you" },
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

export function Tabs<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (v: T) => void
  options: [T, string][]
  label: string
}) {
  return (
    <div role="tablist" aria-label={label} className="flex">
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "h-9 border-b-2 border-transparent px-2 whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            value === id && "border-primary font-medium text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  label,
  on,
  onChange,
}: {
  label: string
  on: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-xs whitespace-nowrap">
      <Switch size="sm" checked={on} onCheckedChange={onChange} />
      {label}
    </label>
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
