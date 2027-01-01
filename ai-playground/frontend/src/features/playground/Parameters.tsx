import { SlidersHorizontal } from "lucide-react"
import type { ReactNode } from "react"
import { Segmented } from "@/components/lab/bits"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { DEFAULT_CONFIG, changedSettings } from "@/lib/config"
import { useLab } from "@/store/lab"

function Row({ label, now, children }: { label: string; now: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_172px] items-center gap-3 py-1.5">
      <div>
        <div>{label}</div>
        <div className="text-meta text-muted-foreground">{now}</div>
      </div>
      <div className="flex items-center justify-end gap-2">{children}</div>
    </div>
  )
}

export function Parameters() {
  const { config, setConfig, models, defaults } = useLab()
  const changed = changedSettings({ ...config, system_prompt: null })
  const temp = config.temperature ?? defaults?.temperature ?? 0
  const pick = (value: string, onChange: (v: string) => void, options: [string, string][], label: string) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={label} className="h-7 w-full text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, l]) => (
          <SelectItem key={v} value={v} className="text-xs">
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="xs" className="h-7" title={changed.join(", ") || "All defaults"}>
          <SlidersHorizontal />
          Parameters{changed.length > 0 && <span className="text-brand-ink">{changed.length} changed</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] px-3 py-2">
        <div className="flex items-center gap-2 pb-1">
          <span className="font-medium">Run parameters</span>
          <Button
            variant="ghost"
            size="xs"
            className="ml-auto"
            disabled={!changed.length}
            onClick={() => setConfig({ ...DEFAULT_CONFIG, system_prompt: config.system_prompt })}
          >
            Reset
          </Button>
        </div>
        <Row label="Temperature" now={`Reader default · ${defaults?.temperature ?? "—"}`}>
          <Slider
            aria-label="Temperature"
            min={0}
            max={2}
            step={0.1}
            value={[temp]}
            onValueChange={([v]) => setConfig({ temperature: v === defaults?.temperature ? null : v })}
          />
          <span className="w-6 text-right text-xs tabular-nums">{temp.toFixed(1)}</span>
        </Row>
        <Row
          label="Timeout per model"
          now={`Auto starts at ${defaults?.timeout ?? "—"}s and adapts to length`}
        >
          {pick(
            String(config.timeout),
            (v) => setConfig({ timeout: v === "null" ? null : Number(v) }),
            [
              ["null", "Automatic"],
              ...[1, 5, 10, 15, 20, 25, 30].map((t) => [String(t), t + "s"] as [string, string]),
            ],
            "Timeout",
          )}
        </Row>
        <Row label="Maximum output tokens" now="Reader sets no cap">
          {pick(
            String(config.max_tokens),
            (v) => setConfig({ max_tokens: v === "null" ? null : Number(v) }),
            [
              ["null", "No cap"],
              ["512", "512"],
              ["1024", "1,024"],
              ["2048", "2,048"],
              ["4096", "4,096"],
              ["8192", "8,192"],
            ],
            "Maximum output tokens",
          )}
        </Row>
        <Row label="Retries" now="Extra tries after Scout fails">
          {pick(
            String(config.retries),
            (v) => setConfig({ retries: Number(v) }),
            [
              ["0", "None"],
              ["1", "1"],
              ["2", "2"],
            ],
            "Retries",
          )}
        </Row>
        <Row label="If a model fails, ask" now="On timeout or outage">
          {pick(
            config.fallback_model ?? "none",
            (v) => setConfig({ fallback_model: v === "none" ? null : v }),
            [
              ["none", "No other model"],
              ...models.filter((m) => m.configured).map((m) => [m.id, m.name] as [string, string]),
            ],
            "Fallback model",
          )}
        </Row>
        <Row label="Replies" now="Reuse matching replies in memory">
          <Segmented
            label="Replies"
            value={config.cache}
            onChange={(cache) => setConfig({ cache })}
            options={[
              { value: "fresh", label: "Fresh" },
              { value: "cached", label: "Reuse cache" },
            ]}
          />
        </Row>
        <p className="border-t pt-2 text-xs text-muted-foreground">
          WorkIt limits total wait across attempts, starting at {defaults?.overall_timeout ?? "—"}s. A cache
          miss makes a live request. Retries and backup calls may cost extra.
        </p>
      </PopoverContent>
    </Popover>
  )
}
