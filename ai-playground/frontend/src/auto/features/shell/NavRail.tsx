import { Navigation } from "@/features/shell/NavRail"
import { useLab } from "@/auto/store/lab"
export function NavRail() {
  const { page, navOpen, set } = useLab()
  return (
    <Navigation
      auto
      page={page}
      navOpen={navOpen}
      go={(p) => {
        if (p !== "settings") set({ page: p })
      }}
      toggle={() => set({ navOpen: !navOpen })}
    />
  )
}
