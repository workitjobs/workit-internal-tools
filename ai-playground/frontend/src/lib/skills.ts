/** Readings give skill names without groups, so the Structured view files them here. */
import { fold } from "./score"

const GROUPS: Record<string, string> = {
  "Programming languages":
    "python java javascript typescript c c++ c# go rust kotlin swift r matlab sql bash ruby php scala html css",
  Frameworks:
    "react next.js node.js flask django fastapi spring express angular vue swiftui pytorch tensorflow scikit-learn pandas numpy opencv jest pytest",
  Tools:
    "docker kubernetes git linux aws azure gcp terraform postgresql mongodb mysql redis firebase snowflake spark airflow tableau excel figma solidworks arduino jenkins github",
}
export const SKILL_GROUPS = [...Object.keys(GROUPS), "Other skills"]
const BY_NAME = new Map(
  Object.entries(GROUPS).flatMap(([g, names]) => names.split(" ").map((n) => [n, g] as const)),
)
export const skillGroup = (name: string) => BY_NAME.get(fold(name)) ?? "Other skills"
