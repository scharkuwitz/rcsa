// Pure rules for a company's risk register: the CycleCompany status machine, who may read and
// write a register, custom value validation and submit validation. No I/O, so they are unit-tested
// (tests/register-rules.test.ts) and shared with the browser (completeness dots in the table).
import { mn } from "@/lib/i18n/mn";
import { dateString, multiLine, oneLine } from "@/lib/schemas/cycles";
import type { ColumnSpec, CycleStatus } from "./cycleRules";
import { HttpError, type AuthUser } from "./guards";

export const COMPANY_STATUSES = ["draft", "open", "in_progress", "sent"] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

/**
 * Every allowed CycleCompany transition, with the event that makes it. Anything else is refused.
 * (`returned` and `approved` are reserved and not reachable yet.)
 */
export const COMPANY_TRANSITIONS: Readonly<Record<CompanyStatus, readonly CompanyStatus[]>> = {
  draft: ["open"], // the auditor publishes the cycle
  open: ["in_progress"], // the risk manager creates the first item
  in_progress: ["sent"], // the risk manager submits
  sent: [],
};

export function canTransition(from: string, to: string): boolean {
  return (COMPANY_TRANSITIONS[from as CompanyStatus] ?? []).includes(to as CompanyStatus);
}

export function assertTransition(from: string, to: string) {
  if (!canTransition(from, to)) {
    throw new HttpError(
      409,
      `Transition ${from} -> ${to} not allowed`,
      mn.register.validation.transition(from, to),
    );
  }
}

/** What access to a register depends on. */
export interface RegisterScope {
  companyId: string;
  status: string;
  cycleStatus: CycleStatus;
}

/**
 * Reading: an auditor may read any register (a live view, drafts in progress included); a risk
 * manager only their own company's, and never before the cycle is published (404, as if absent).
 */
export function assertCanRead(user: AuthUser, scope: RegisterScope) {
  if (user.role === "group_auditor") return;
  if (user.role !== "risk_manager" || !user.companyId || user.companyId !== scope.companyId) {
    throw new HttpError(403, "Forbidden");
  }
  if (scope.cycleStatus === "draft" || scope.status === "draft") {
    throw new HttpError(404, "Register not published", mn.errors.notFound);
  }
}

/**
 * Writing items (and submitting): only the company's own risk manager, only while the cycle is open
 * and the register is open or in progress. Sent registers and closed cycles answer 409.
 */
export function assertCanWrite(user: AuthUser, scope: RegisterScope) {
  if (user.role !== "risk_manager") throw new HttpError(403, "Forbidden");
  assertCanRead(user, scope);
  const v = mn.register.validation;
  if (scope.cycleStatus === "closed") throw new HttpError(409, "Cycle is closed", v.closed);
  if (scope.status === "sent") throw new HttpError(409, "Register was sent", v.sent);
  if (scope.cycleStatus !== "open" || (scope.status !== "open" && scope.status !== "in_progress")) {
    throw new HttpError(409, "Register is not writable", mn.errors.conflict);
  }
}

export function canWrite(user: AuthUser, scope: RegisterScope): boolean {
  try {
    assertCanWrite(user, scope);
    return true;
  } catch {
    return false;
  }
}

/** Overdue is a computed badge, not a status: past the due date (YYYY-MM-DD) and not yet sent. */
export function isOverdue(dueDate: string, status: string, today: string): boolean {
  return dueDate < today && status !== "sent";
}

// ---------- item values ----------

/** The editable values of an item, as the API and the register screen carry them. */
export interface ItemValues {
  dept: string;
  typeId: string | null;
  risk: string;
  cause: string;
  description: string;
  currentControl: string;
  likelihood: number | null;
  impact: number | null;
  responseTypeId: string | null;
  action: string;
  owner: string;
  dueDate: string | null;
  isTop: boolean;
  customValues: Record<string, unknown>;
}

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

/** The value an item has for a column (custom columns read custom_values). */
export function valueOf(item: ItemValues, key: string): unknown {
  const field = SYSTEM_FIELDS[key];
  return field ? item[field] : item.customValues[key];
}

/** Filled: a non-blank string, a number, or a yes/no answer (false counts as answered). */
export function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "boolean";
}

/** Enabled required columns that the item leaves empty. Computed columns are never required. */
export function missingColumns(item: ItemValues, columns: readonly ColumnSpec[]): ColumnSpec[] {
  return columns.filter(
    (c) =>
      c.isEnabled && c.isRequired && c.dataType !== "computed" && !isFilled(valueOf(item, c.key)),
  );
}

export const CUSTOM_TEXT_MAX = 500;
export const CUSTOM_LONGTEXT_MAX = 4000;

/**
 * Problems with custom values a client sends: each key must be an enabled custom column, and each
 * value must fit its type and options. `null` clears a value.
 */
export function customValueErrors(
  columns: readonly ColumnSpec[],
  values: Readonly<Record<string, unknown>>,
): string[] {
  const v = mn.register.validation;
  const byKey = new Map(
    columns.filter((c) => c.section === "custom" && c.isEnabled).map((c) => [c.key, c]),
  );
  const errors: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    const col = byKey.get(key);
    if (!col) {
      errors.push(v.unknownColumn(key));
      continue;
    }
    if (value === null) continue;
    let ok: boolean;
    switch (col.dataType) {
      case "text":
        ok = typeof value === "string" && value.length <= CUSTOM_TEXT_MAX && oneLine(value);
        break;
      case "longtext":
        ok = typeof value === "string" && value.length <= CUSTOM_LONGTEXT_MAX && multiLine(value);
        break;
      case "number":
        ok = typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e12;
        break;
      case "date":
        ok = dateString.safeParse(value).success;
        break;
      case "boolean":
        ok = typeof value === "boolean";
        break;
      case "select":
        if (typeof value === "string" && !(col.options ?? []).some((o) => o.code === value)) {
          errors.push(v.badOption(col.label));
          continue;
        }
        ok = typeof value === "string";
        break;
      default:
        ok = false;
    }
    if (!ok) errors.push(v.badValue(col.label));
  }
  return errors;
}

/**
 * Every reason a register cannot be submitted yet (empty when it can): at least one item, every
 * enabled required column filled on every item (listed by № and column), and enough TOP items.
 */
export function submitErrors(input: {
  items: readonly (ItemValues & { seq: number })[];
  columns: readonly ColumnSpec[];
  topMin: number;
}): string[] {
  const v = mn.register.validation;
  const errors: string[] = [];
  if (input.items.length === 0) errors.push(v.noItems);
  for (const item of [...input.items].sort((a, b) => a.seq - b.seq)) {
    for (const c of missingColumns(item, input.columns)) errors.push(v.missing(item.seq, c.label));
  }
  const top = input.items.filter((i) => i.isTop).length;
  if (top < input.topMin) errors.push(v.topMin(top, input.topMin));
  return errors;
}
