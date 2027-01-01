import { toast } from "sonner"
import { api } from "@/services"
import { Button } from "@/components/ui/button"
import { PageHead, TH, TD } from "@/components/lab/Page"
import { Switch } from "@/components/ui/switch"
import { useLab } from "@/store/lab"

export default function Settings() {
  const { theme, set, models, refresh, loading, clearHistory, experiments } = useLab()
  return (
    <div className="h-full overflow-auto">
      <PageHead title="Settings" />
      <div className="max-w-3xl space-y-7 p-5">
        <label className="flex items-center gap-2 font-medium">
          <Switch
            checked={theme === "dark"}
            onCheckedChange={(dark) => set({ theme: dark ? "dark" : "light" })}
          />
          Dark mode
        </label>
        <section>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Model configuration</h2>
            <Button size="xs" variant="outline" disabled={loading} onClick={refresh}>
              Refresh catalog
            </Button>
          </div>
          <p className="my-2 text-muted-foreground">
            Change provider settings in WorkIt’s environment and restart the API. Configured models may still
            be offline.
          </p>
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                {["Preset", "Model", "Status", "USD per million · in / out"].map((x) => (
                  <th key={x} className={TH}>
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {models.map((m) => (
                <tr key={m.id}>
                  <td className={TD}>{m.id}</td>
                  <td className={TD}>
                    <code>{m.model}</code>
                  </td>
                  <td className={TD}>{m.configured ? "Configured" : "Missing provider key"}</td>
                  <td className={TD}>
                    {m.price ? `$${m.price.input} / $${m.price.output}` : "No price configured"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section>
          <h2 className="font-semibold">Reply cache</h2>
          <p className="my-2 text-muted-foreground">
            The local API holds up to 64 successful replies in memory. Reuse is opt-in under Parameters.
            Configure MODEL_PRICES in WorkIt for estimates.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              try {
                await api.clearCache()
                toast.success("Reply cache cleared.")
              } catch {
                toast.error("Could not clear the API cache.")
              }
            }}
          >
            Clear reply cache
          </Button>
        </section>
        <section>
          <h2 className="font-semibold">Local history</h2>
          <p className="my-2 text-muted-foreground">
            The last 20 results, including extracted information and replies, stay in this browser. Original
            uploads are kept only while open. Manage the last eight evaluation summaries separately in
            Experiments.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={!experiments.length}
            onClick={() => {
              if (
                window.confirm(
                  "Stop waiting for individual runs and clear this browser’s comparison history?",
                )
              )
                clearHistory()
            }}
          >
            Clear history
          </Button>
        </section>
      </div>
    </div>
  )
}
