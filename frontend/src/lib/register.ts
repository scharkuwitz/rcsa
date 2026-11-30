// Display helpers for the register screen (completeness dots, grade label). The backend enforces
// the real rules (backend/app/rules.py); these only mirror them for the UI.
import type { ColumnSpec, ItemValues } from "./types";

/** System column key → the item field that holds it. Computed columns (level, grade) have none. */
export const SYSTEM_FIELDS: Readonly<Record<string, Exclude<keyof ItemValues, "customValues">>> = {
  dept: "dept",
  type_id: "typeId",
  risk: "risk",
  cause: "cause",
  description: "description",
  current_control: "currentControl",
  likelihood: "likelihood",
  impact: "impact",
  response_type_id: "responseTypeId",
  action: "action",
  owner: "owner",
  due_date: "dueDate",
  is_top: "isTop",
};

export function valueOf(item: ItemValues, key: string): unknown {
  const field = SYSTEM_FIELDS[key];
  return field ? item[field] : item.customValues[key];
}

function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "boolean";
}

/** Enabled required columns that the item leaves empty. */
export function missingColumns(item: ItemValues, columns: readonly ColumnSpec[]): ColumnSpec[] {
  return columns.filter(
    (c) =>
      c.isEnabled && c.isRequired && c.dataType !== "computed" && !isFilled(valueOf(item, c.key)),
  );
}

/** Grade + rank, e.g. `M (13)`. */
export function formatGrade(grade: string | null, rank: number | null): string {
  return grade == null || rank == null ? "" : `${grade} (${rank})`;
}
