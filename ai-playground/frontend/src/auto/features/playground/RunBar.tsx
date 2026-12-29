import { ChevronDown, Copy, Play, Plus, X } from "lucide-react"
import type { ReactNode } from "react"
import { Tip, Toggle } from "@/auto/components/lab/bits"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { fmtInt } from "@/lib/format"
import {
  DEFAULT_CONFIGS,
  MODELS,
  distinctLabel,
  getApplicant,
  getCase,
  getKey,
  listCases,
} from "@/auto/services/lab"
import { isRunning, modelName, useLab, useRun } from "@/auto/store/lab"
import type { Config } from "@/auto/types"

export function RunBar() {
  const { starting, configs, withRules, set, run } = useLab()
  const current = useRun()
  const running = isRunning(current)
  const blocked = starting
    ? "Starting…"
    : configs.length < 2 && !(withRules && !configs.length)
      ? "Pick at least two configurations"
      : running
        ? "A run is in progress"
        : null
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b px-2.5 py-1.5">
      <CasePicker />
      <span className="text-xs text-muted-foreground">with</span>
      {configs.map((c) => (
        <ConfigChip key={c.id} config={c} />
      ))}
      {MODELS.length === 0 ? (
        <span className="text-muted-foreground text-xs">No models configured</span>
      ) : (
        configs.length < 4 && <AddConfig />
      )}
      <div className="ml-auto flex items-center gap-3">
        <Toggle label="Rules only column" on={withRules} onChange={(v) => set({ withRules: v })} />
        <Tip text={blocked ?? "Ctrl or ⌘ + Enter"}>
          <span tabIndex={blocked ? 0 : -1}>
            <Button size="sm" className="h-7 text-xs" disabled={!!blocked} onClick={run}>
              <Play className="size-3 fill-current" />
              {current ? "Run again" : !configs.length ? "Run rules" : `Compare ${configs.length}`}
            </Button>
          </span>
        </Tip>
      </div>
    </div>
  )
}

function CasePicker() {
  const { caseId, openCase } = useLab()
  const app = getCase(caseId)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="xs" className="h-7">
          <span className="font-medium">{app.company}</span>
          <span className="font-normal text-muted-foreground">{getApplicant(app.applicantId).name}</span>
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-96">
        {listCases().map((a) => (
          <DropdownMenuItem key={a.id} onSelect={() => openCase(a.id)} className="items-start">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{a.company}</span>
              <span className="block text-xs text-muted-foreground">
                {a.role}, as {getApplicant(a.applicantId).name}
              </span>
            </span>
            <span className="text-right text-xs text-muted-foreground">
              <span className="block">{a.layout}</span>
              <span className={getKey(a.id) ? "block" : "block text-miss"}>
                {getKey(a.id) ? "Answer key" : "No answer key"}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-center gap-3">
      <span>{label}</span>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  )
}
function Pick({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: [string, string][]
  onChange: (v: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={label} className="h-7 w-full text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, text]) => (
          <SelectItem key={v} value={v} className="text-xs">
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ConfigChip({ config: c }: { config: Config }) {
  const { setConfig, removeConfig, addConfig, configs } = useLab()
  const labelFor = (name: string) =>
    distinctLabel(
      name.trim() || modelName(c.model),
      configs.filter((x) => x.id !== c.id),
    )
  const finishLabel = () => {
    const label = labelFor(c.label)
    if (label !== c.label) setConfig(c.id, { label })
  }
  return (
    <span className="inline-flex h-7 items-center rounded-md border text-xs">
      <Popover
        onOpenChange={(open) => {
          if (!open) finishLabel()
        }}
      >
        <PopoverTrigger className="flex h-full items-center gap-1 rounded-l-md pr-1 pl-2 whitespace-nowrap outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
          {c.label || "Untitled"}
          <ChevronDown className="size-3 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 space-y-2.5 p-3">
          <Line label="Label">
            <Input
              aria-label="Label"
              value={c.label}
              onChange={(e) => setConfig(c.id, { label: e.target.value })}
              onBlur={finishLabel}
              className="h-7 text-xs"
            />
          </Line>
          <Line label="Model">
            <Pick
              label="Model"
              value={c.model}
              options={MODELS.map((m) => [m.id, m.name])}
              onChange={(v) => {
                // A label the person did not write follows the model
                const auto = c.label === modelName(c.model) || c.label.startsWith(modelName(c.model) + " · ")
                setConfig(c.id, {
                  model: v as Config["model"],
                  ...(auto && { label: labelFor(c.label.replace(modelName(c.model), modelName(v))) }),
                })
              }}
            />
          </Line>
          <Line label="Temperature">
            <Slider
              aria-label="Temperature"
              min={0}
              max={2}
              step={0.1}
              value={[c.temperature]}
              onValueChange={([v]) => setConfig(c.id, { temperature: v })}
            />
            <span className="w-6 text-right text-xs tabular-nums">{c.temperature.toFixed(1)}</span>
          </Line>
          <Line label="Output limit">
            <Pick
              label="Output limit"
              value={String(c.maxTokens)}
              options={Array.from(new Set([1024, 2048, 4096, 8192, c.maxTokens])).map((n) => [
                String(n),
                `${fmtInt(n)} tokens`,
              ])}
              onChange={(v) =>
                setConfig(c.id, {
                  maxTokens: +v,
                  label: labelFor(c.label.replace(`· ${fmtInt(c.maxTokens)}`, `· ${fmtInt(+v)}`)),
                })
              }
            />
          </Line>
          <Line label="Timeout per call">
            <Pick
              label="Timeout per call"
              value={String(c.timeout)}
              options={Array.from(new Set([5, 10, 20, 30, 60, c.timeout])).map((n) => [String(n), `${n}s`])}
              onChange={(v) => setConfig(c.id, { timeout: +v })}
            />
          </Line>
          <Line label="Retries per call">
            <Pick
              label="Retries per call"
              value={String(c.retries)}
              options={[
                ["0", "None"],
                ["1", "1"],
                ["2", "2"],
              ]}
              onChange={(v) => setConfig(c.id, { retries: +v })}
            />
          </Line>
          <p className="border-t pt-2 text-xs text-muted-foreground">Changes apply to the next run.</p>
          <Button variant="ghost" size="xs" disabled={configs.length >= 4} onClick={() => addConfig(c)}>
            <Copy />
            Duplicate
          </Button>
        </PopoverContent>
      </Popover>
      <button
        type="button"
        aria-label={`Remove ${c.label}`}
        onClick={() => removeConfig(c.id)}
        className="mr-0.5 rounded-sm p-1 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-3" />
      </button>
    </span>
  )
}

function AddConfig() {
  const { addConfig } = useLab()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="xs" className="h-7">
          <Plus />
          Add
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {MODELS.map((m) => (
          <DropdownMenuItem
            key={m.id}
            onSelect={() => addConfig({ ...DEFAULT_CONFIGS[0], model: m.id, label: m.name })}
          >
            {m.name}
            <span className="ml-auto text-xs text-muted-foreground">{m.provider}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
