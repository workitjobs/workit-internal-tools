import type { ReactNode } from "react"

export function PageHead({
  title,
  children,
  actions,
}: {
  title: string
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-1.5">
      <h1 className="text-sm font-semibold">{title}</h1>
      {children && <div className="text-xs text-muted-foreground">{children}</div>}
      <div className="ml-auto flex items-center gap-2">{actions}</div>
    </div>
  )
}
export const TH =
  "sticky top-0 z-10 border-b bg-background px-3 py-1.5 text-left text-xs font-normal whitespace-nowrap text-muted-foreground"
export const TD = "border-b px-3 py-1.5"
