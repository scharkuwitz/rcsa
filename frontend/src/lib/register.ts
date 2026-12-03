// Display helpers for the register screen (completeness dots, grade label). The backend enforces
// the real rules (backend/app/rules.py); these only mirror them for the UI.
import type { ColumnSpec, ItemValues, RefData } from "./types";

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
  scope: "scope",
  consequence: "consequence",
  need_action: "needAction",
  start_date: "startDate",
  ogsm: "ogsm",
  monitor_date: "monitorDate",
  target_grade: "targetGrade",
};

/** Grades above L need a plan (methodology 2.4.1): these columns, when shown, become required. */
export const PLAN_COLUMNS = ["need_action", "action", "owner", "due_date"];
export const ACCEPT_CODE = "accept";

export const needsPlan = (grade: string | null) => grade !== null && grade !== "L";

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

/** Shown columns the item must fill but leaves empty: the required ones, plus the plan columns for
 * grades above L. */
export function missingColumns(
  item: ItemValues & { grade: string | null },
  columns: readonly ColumnSpec[],
): ColumnSpec[] {
  const plan = needsPlan(item.grade);
  return columns.filter(
    (c) =>
      c.isEnabled &&
      (c.isRequired || (plan && PLAN_COLUMNS.includes(c.key))) &&
      c.dataType !== "computed" &&
      !isFilled(valueOf(item, c.key)),
  );
}

/** What keeps an item from being complete: missing column names, then the 2.4.1 rule messages. */
export function itemProblems(
  item: ItemValues & { grade: string | null },
  columns: readonly ColumnSpec[],
  ref: RefData,
  messages: { planRequired: string; acceptNotAllowed: string },
): string[] {
  const out = missingColumns(item, columns).map((c) => c.label);
  if (!needsPlan(item.grade)) return out;
  const shown = (key: string) => columns.some((c) => c.key === key && c.isEnabled);
  if (shown("need_action") && item.needAction === "no") out.push(messages.planRequired);
  const accept = ref.responseTypes.find((r) => r.code === ACCEPT_CODE)?.id;
  if (shown("response_type_id") && accept && item.responseTypeId === accept) {
    out.push(messages.acceptNotAllowed);
  }
  return out;
}

/** Grade + rank, e.g. `M (13)`. */
export function formatGrade(grade: string | null, rank: number | null): string {
  return grade == null || rank == null ? "" : `${grade} (${rank})`;
}
