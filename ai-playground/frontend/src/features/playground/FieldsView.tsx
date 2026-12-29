import type { RowGroup } from "@/lib/compare"
import { useLab } from "@/store/lab"
import { emptyResults, type Comparison } from "./columns"
import { ColumnHeader } from "./ColumnHeader"
import { CompareTable, type TableColumn } from "./CompareTable"

export function tableColumns(data: Comparison): TableColumn[] {
  return data.columns.map((c, i) => ({
    id: c.id,
    modelId: c.kind === "model" ? c.id : null,
    header: <ColumnHeader column={c} index={i} data={data} />,
    hatch: c.kind === "model" && c.fallback,
    dim: c.kind === "model" && c.stale,
    busy:
      c.kind === "model"
        ? c.state?.status === "running" || c.state?.status === "waiting"
        : !c.reading && !data.experiment?.finished,
  }))
}

export function FieldsView({ data, groups }: { data: Comparison; groups: RowGroup[] }) {
  const diffOnly = useLab((s) => s.diffOnly)
  return (
    <CompareTable
      groups={groups}
      columns={tableColumns(data)}
      hasKey={!!data.answer}
      empty={
        !data.groups.length || data.columns.every((c) => !c.reading)
          ? emptyResults(data)
          : diffOnly
            ? "Every reading here matches. Turn off Differences only to see the values."
            : "Nothing in this section."
      }
    />
  )
}
