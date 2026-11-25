// Pure rules for setting up a risk cycle: what may change in which status, column validation and
// publish validation. No I/O, so every rule is unit-tested (tests/cycle-rules.test.ts); the
// service in cycles.ts applies them inside a transaction that holds a lock on the cycle row.
import { mn } from "@/lib/i18n/mn";
import type { ColumnDataType, ColumnSection } from "./defaultColumns";
import { HttpError } from "./guards";

export const CYCLE_STATUSES = ["draft", "open", "closed"] as const;
export type CycleStatus = (typeof CYCLE_STATUSES)[number];

/** Data types a custom column may use (ref, score and computed belong to system columns). */
export const CUSTOM_DATA_TYPES = [
  "text",
  "longtext",
  "number",
  "date",
  "select",
  "boolean",
] as const;
export type CustomDataType = (typeof CUSTOM_DATA_TYPES)[number];

export const CUSTOM_KEY_RE = /^custom_[a-z0-9_]{1,50}$/;

export interface ColumnOption {
  code: string;
  label: string;
}

/** A column as stored (order = position in the list). */
export interface ColumnSpec {
  key: string;
  label: string;
  section: ColumnSection;
  dataType: ColumnDataType;
  isRequired: boolean;
  isEnabled: boolean;
  isSystem: boolean;
  isLocked: boolean;
  options: ColumnOption[] | null;
  help: string | null;
}

/** What a client sends per column; system columns only contribute the toggles. */
export interface ColumnInput {
  key: string;
  label: string;
  dataType: string;
  isRequired: boolean;
  isEnabled: boolean;
  options?: ColumnOption[] | null;
  help?: string | null;
}

/** Fields of the Үндсэн мэдээлэл tab, and the ones that stay editable once a cycle is open. */
export const INFO_FIELDS = ["year", "title", "startDate", "dueDate", "topMin", "note"] as const;
export type InfoField = (typeof INFO_FIELDS)[number];
const OPEN_EDITABLE: readonly InfoField[] = ["dueDate", "note"];

const conflict = (reason: string, userMessage: string) => new HttpError(409, reason, userMessage);

function assertNotClosed(status: CycleStatus) {
  if (status === "closed") throw conflict("Cycle is closed", mn.cycles.validation.closed);
}

/** Columns, the reference version, deleting and publishing: draft only. */
export function assertDraft(status: CycleStatus) {
  assertNotClosed(status);
  if (status !== "draft") throw conflict("Cycle is not a draft", mn.cycles.validation.notDraft);
}

export function assertCanClose(status: CycleStatus) {
  assertNotClosed(status);
  if (status !== "open") throw conflict("Cycle is not open", mn.cycles.validation.notOpen);
}

/** Basic info: anything while draft; only due date and note once open; nothing once closed. */
export function assertInfoEditable(status: CycleStatus, changed: readonly InfoField[]) {
  assertNotClosed(status);
  if (status === "draft") return;
  const frozen = changed.find((f) => !OPEN_EDITABLE.includes(f));
  if (frozen) {
    const label = {
      year: mn.cycles.year,
      title: mn.cycles.titleField,
      startDate: mn.cycles.startDate,
      dueDate: mn.cycles.dueDate,
      topMin: mn.cycles.topMin,
      note: mn.cycles.note,
    }[frozen];
    throw conflict(`Field ${frozen} is frozen`, mn.cycles.validation.fieldFrozen(label));
  }
}

/**
 * Companies: the set may change only while draft; once open only the auditor per company may
 * change; nothing once closed.
 */
export function assertCompanyChangeAllowed(
  status: CycleStatus,
  current: readonly string[],
  next: readonly string[],
) {
  assertNotClosed(status);
  if (status === "draft") return;
  const a = new Set(current);
  const same = a.size === new Set(next).size && next.every((id) => a.has(id));
  if (!same) {
    throw conflict("Company set is frozen", mn.cycles.validation.companySetFrozen);
  }
}

/** Due date on or after the start date (dates as YYYY-MM-DD or Date). */
export function datesInOrder(startDate: Date, dueDate: Date): boolean {
  return dueDate.getTime() >= startDate.getTime();
}

/**
 * Builds the column list to store from the client's list and the cycle's current system columns.
 * System columns keep their label, type, section, help and lock from the template; the client only
 * toggles, requires and orders them. Custom columns are taken as sent (validated afterwards).
 */
export function mergeColumns(
  input: readonly ColumnInput[],
  systemColumns: readonly ColumnSpec[],
): ColumnSpec[] {
  const system = new Map(systemColumns.filter((c) => c.isSystem).map((c) => [c.key, c]));
  return input.map((c) => {
    const sys = system.get(c.key);
    if (sys) {
      return { ...sys, isEnabled: c.isEnabled, isRequired: c.isRequired };
    }
    return {
      key: c.key,
      label: c.label.trim(),
      section: "custom",
      dataType: c.dataType as ColumnDataType,
      isRequired: c.isRequired,
      isEnabled: c.isEnabled,
      isSystem: false,
      isLocked: false,
      options:
        c.dataType === "select"
          ? (c.options ?? []).map((o) => ({ code: o.code.trim(), label: o.label.trim() }))
          : null,
      help: c.help?.trim() || null,
    };
  });
}

/** Errors that make a column list unusable: duplicate keys and select columns without options. */
export function structuralColumnErrors(columns: readonly ColumnSpec[]): string[] {
  const v = mn.cycles.validation;
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const c of columns) {
    if (seen.has(c.key)) errors.push(v.duplicateKey(c.key));
    seen.add(c.key);
    if (c.dataType === "select") {
      const opts = c.options ?? [];
      if (opts.length === 0 || opts.some((o) => !o.label || !o.code)) {
        errors.push(v.selectNoOptions(c.label));
      } else if (new Set(opts.map((o) => o.code)).size !== opts.length) {
        errors.push(v.duplicateOption(c.label));
      } else if (new Set(opts.map((o) => o.label)).size !== opts.length) {
        errors.push(v.duplicateOption(c.label));
      }
    }
  }
  return errors;
}

/**
 * Every rule for a column list the auditor saves: system columns are all present with their type,
 * locked ones stay on (and keep their required flag), computed and disabled columns are not
 * required, custom columns have a `custom_*` key, a custom type and a label.
 */
export function validateColumns(
  columns: readonly ColumnSpec[],
  systemColumns: readonly ColumnSpec[],
): string[] {
  const v = mn.cycles.validation;
  const errors = structuralColumnErrors(columns);
  const byKey = new Map(columns.map((c) => [c.key, c]));
  for (const sys of systemColumns.filter((c) => c.isSystem)) {
    const c = byKey.get(sys.key);
    if (!c) {
      errors.push(v.systemMissing(sys.label));
      continue;
    }
    if (c.dataType !== sys.dataType || c.section !== sys.section || !c.isSystem) {
      errors.push(v.systemChanged(sys.label));
    }
    if (sys.isLocked && (!c.isEnabled || c.isRequired !== sys.isRequired)) {
      errors.push(v.lockedChanged(sys.label));
    }
  }
  const systemKeys = new Set(systemColumns.filter((c) => c.isSystem).map((c) => c.key));
  for (const c of columns) {
    if (!c.label) errors.push(v.emptyLabel);
    if (c.dataType === "computed" && c.isRequired) errors.push(v.computedRequired(c.label));
    if (!c.isEnabled && c.isRequired) errors.push(v.disabledRequired(c.label));
    if (!systemKeys.has(c.key)) {
      if (!CUSTOM_KEY_RE.test(c.key)) errors.push(v.badCustomKey(c.key));
      if (!(CUSTOM_DATA_TYPES as readonly string[]).includes(c.dataType)) {
        errors.push(v.badCustomType(c.label || c.key));
      }
    }
  }
  return [...new Set(errors)];
}

/**
 * The auditor suggested for each company of a new cycle: whoever had it most recently (if still an
 * active auditor), otherwise the seeded default mapping (company code → auditor email), else none.
 * `recent` is ordered newest cycle first.
 */
export function suggestAuditors(
  companies: readonly { id: string; code: string }[],
  activeAuditors: readonly { id: string; email: string }[],
  recent: readonly { companyId: string; auditorId: string | null }[],
  seedDefaults: Readonly<Record<string, string>>,
): { companyId: string; auditorId: string | null }[] {
  const active = new Set(activeAuditors.map((a) => a.id));
  const byEmail = new Map(activeAuditors.map((a) => [a.email, a.id]));
  const lastUsed = new Map<string, string>();
  for (const r of recent) {
    if (r.auditorId && active.has(r.auditorId) && !lastUsed.has(r.companyId)) {
      lastUsed.set(r.companyId, r.auditorId);
    }
  }
  return companies.map((co) => ({
    companyId: co.id,
    auditorId: lastUsed.get(co.id) ?? byEmail.get(seedDefaults[co.code] ?? "") ?? null,
  }));
}

export interface PublishInput {
  status: CycleStatus;
  startDate: Date;
  dueDate: Date;
  companyCount: number;
  columns: readonly ColumnSpec[];
}

/** All reasons a draft cannot be published yet (empty when it can). */
export function publishErrors(input: PublishInput): string[] {
  const v = mn.cycles.validation;
  const errors: string[] = [];
  if (input.companyCount < 1) errors.push(v.noCompanies);
  if (!datesInOrder(input.startDate, input.dueDate)) errors.push(v.dueBeforeStart);
  errors.push(...structuralColumnErrors(input.columns));
  return errors;
}

/** Throws 409 when the cycle is not a draft and 400 with every problem when it is not ready. */
export function assertPublishable(input: PublishInput) {
  assertDraft(input.status);
  const errors = publishErrors(input);
  if (errors.length) {
    throw new HttpError(
      400,
      "Cycle is not ready to publish",
      mn.cycles.validation.publishFailed,
      errors,
    );
  }
}
