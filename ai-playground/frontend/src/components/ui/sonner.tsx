import { Toaster as Sonner } from "sonner"
import { useLab } from "@/store/lab"

export function Toaster() {
  const theme = useLab((s) => s.theme)
  return (
    <Sonner
      theme={theme}
      position="bottom-right"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
    />
  )
}
