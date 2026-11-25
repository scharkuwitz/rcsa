import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { mn } from "@/lib/i18n/mn";
import { defaultAuditorEmailByCompany } from "../../prisma/seed-data/people";
import {
  assertCanClose,
  assertCompanyChangeAllowed,
  assertDraft,
  assertInfoEditable,
  assertPublishable,
  datesInOrder,
  mergeColumns,
  suggestAuditors,
  validateColumns,
  type ColumnInput,
  type ColumnOption,
  type ColumnSpec,
  type CycleStatus,
  type InfoField,
} from "./cycleRules";
import { defaultColumns, type ColumnDataType, type ColumnSection } from "./defaultColumns";
import { HttpError, type AuthUser } from "./guards";

type Tx = Prisma.TransactionClient;

// ---------- formatting ----------

/** A DATE column as YYYY-MM-DD (Prisma returns it as UTC midnight). */
export const toDateString = (d: Date) => d.toISOString().slice(0, 10);
/** YYYY-MM-DD → the Date Prisma stores in a DATE column. */
export const fromDateString = (s: string) => new Date(`${s}T00:00:00.000Z`);

export function toColumnSpec(c: {
  key: string;
  label: string;
  section: string;
  dataType: string;
  isRequired: boolean;
  isEnabled: boolean;
  isSystem: boolean;
  isLocked: boolean;
  options: Prisma.JsonValue;
  help: string | null;
}): ColumnSpec {
  return {
    key: c.key,
    label: c.label,
    section: c.section as ColumnSection,
    dataType: c.dataType as ColumnDataType,
    isRequired: c.isRequired,
    isEnabled: c.isEnabled,
    isSystem: c.isSystem,
    isLocked: c.isLocked,
    options: Array.isArray(c.options) ? (c.options as unknown as ColumnOption[]) : null,
    help: c.help,
  };
}

/**
 * Revisions let a tab save prove it was edited from the current data: the client sends back the
 * revision it loaded, and a save over changes made meanwhile (by another auditor) is a 409.
 */
function revisionOf(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("base64url").slice(0, 22);
}

/** Of the columns in display order. */
function columnsRevision(columns: readonly ColumnSpec[]): string {
  return revisionOf(
    columns.map((c) => [c.key, c.label, c.dataType, c.isEnabled, c.isRequired, c.options, c.help]),
  );
}

/** Of the company set and its auditors. */
function companiesRevision(rows: readonly { companyId: string; auditorId: string | null }[]) {
  return revisionOf(rows.map((r) => `${r.companyId}:${r.auditorId ?? ""}`).sort());
}

/** Of the basic info fields. */
function infoRevision(c: {
  year: number;
  title: string;
  startDate: Date;
  dueDate: Date;
  topMin: number;
  note: string | null;
}): string {
  return revisionOf([
    c.year,
    c.title,
    toDateString(c.startDate),
    toDateString(c.dueDate),
    c.topMin,
    c.note,
  ]);
}

function cycleRevision(
  info: Parameters<typeof infoRevision>[0],
  columns: readonly ColumnSpec[],
  companies: readonly { companyId: string; auditorId: string | null }[],
): string {
  return revisionOf([infoRevision(info), columnsRevision(columns), companiesRevision(companies)]);
}

function assertRevision(expected: string, actual: string) {
  if (expected !== actual) {
    throw new HttpError(409, "Stale revision", mn.cycles.validation.staleEdit);
  }
}

const notFound = () => new HttpError(404, "Cycle not found", mn.errors.notFound);

/**
 * Locks the cycle row for the rest of the transaction and returns its status, so a publish and a
 * concurrent edit cannot interleave (the edit either sees the draft and finishes first, or waits
 * and then sees `open`).
 */
async function lockCycle(tx: Tx, id: string): Promise<CycleStatus> {
  const rows = await tx.$queryRaw<{ status: string }[]>`
    SELECT status FROM risk_cycles WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw notFound();
  return rows[0].status as CycleStatus;
}

function audit(
  tx: Tx,
  user: AuthUser,
  entry: {
    entity?: string;
    entityId: string;
    action: string;
    fromStatus?: string;
    toStatus?: string;
    comment?: string;
  },
) {
  return tx.auditLog.create({
    data: { entity: "risk_cycle", ...entry, userId: user.id },
  });
}

// ---------- reads ----------

export interface CycleListItem {
  id: string;
  year: number;
  title: string;
  status: CycleStatus;
  startDate: string;
  dueDate: string;
  sentAt: string | null;
  closedAt: string | null;
  companyCount: number;
  companiesByStatus: Record<string, number>;
}

export async function listCycles(): Promise<CycleListItem[]> {
  // Prisma loads the companies in a second statement: a repeatable-read transaction makes both
  // see the same snapshot, so a publish in between cannot mix old and new statuses.
  const cycles = await db.$transaction(
    (tx) =>
      tx.riskCycle.findMany({
        orderBy: [{ year: "desc" }, { createdAt: "desc" }],
        include: { companies: { select: { status: true } } },
      }),
    { isolationLevel: "RepeatableRead" },
  );
  return cycles.map((c) => {
    const companiesByStatus: Record<string, number> = {};
    for (const { status } of c.companies) {
      companiesByStatus[status] = (companiesByStatus[status] ?? 0) + 1;
    }
    return {
      id: c.id,
      year: c.year,
      title: c.title,
      status: c.status as CycleStatus,
      startDate: toDateString(c.startDate),
      dueDate: toDateString(c.dueDate),
      sentAt: c.sentAt?.toISOString() ?? null,
      closedAt: c.closedAt?.toISOString() ?? null,
      companyCount: Object.values(companiesByStatus).reduce((a, b) => a + b, 0),
      companiesByStatus,
    };
  });
}

export interface CycleDetail {
  id: string;
  year: number;
  title: string;
  status: CycleStatus;
  startDate: string;
  dueDate: string;
  topMin: number;
  note: string | null;
  refVersion: { id: string; name: string };
  sentAt: string | null;
  closedAt: string | null;
  createdAt: string;
  columns: (ColumnSpec & { id: string; order: number })[];
  infoRevision: string;
  columnsRevision: string;
  companiesRevision: string;
  /** Of everything publish freezes; publish must name the one the auditor confirmed. */
  revision: string;
  companies: {
    id: string;
    companyId: string;
    companyName: string;
    auditorId: string | null;
    auditorName: string | null;
    /** False when the assigned auditor has since been deactivated (the assignment is kept). */
    auditorActive: boolean;
    status: string;
    openedAt: string | null;
  }[];
}

export async function getCycle(id: string): Promise<CycleDetail> {
  // Repeatable read keeps every statement on one snapshot, so a publish in between cannot pair a
  // draft cycle with open company rows. A transaction is one connection: the statements run one
  // after another, since Prisma would send sibling relations of one `include` in parallel (#4).
  const c = await db.$transaction(
    async (tx) => {
      const cycle = await tx.riskCycle.findUnique({
        where: { id },
        include: { refVersion: { select: { id: true, name: true } } },
      });
      if (!cycle) return null;
      const columns = await tx.cycleColumn.findMany({
        where: { cycleId: id },
        orderBy: { order: "asc" },
      });
      const rows = await tx.cycleCompany.findMany({
        where: { cycleId: id },
        include: { company: true },
        orderBy: { company: { order: "asc" } },
      });
      const auditorIds = [...new Set(rows.flatMap((r) => (r.auditorId ? [r.auditorId] : [])))];
      const auditors = await tx.user.findMany({
        where: { id: { in: auditorIds } },
        select: { id: true, fullName: true, isActive: true },
      });
      const byId = new Map(auditors.map((a) => [a.id, a]));
      const companies = rows.map((r) => ({
        ...r,
        auditor: r.auditorId ? (byId.get(r.auditorId) ?? null) : null,
      }));
      return { ...cycle, columns, companies };
    },
    { isolationLevel: "RepeatableRead" },
  );
  if (!c) throw notFound();
  const columns = c.columns.map(toColumnSpec);
  return {
    id: c.id,
    year: c.year,
    title: c.title,
    status: c.status as CycleStatus,
    startDate: toDateString(c.startDate),
    dueDate: toDateString(c.dueDate),
    topMin: c.topMin,
    note: c.note,
    refVersion: c.refVersion,
    sentAt: c.sentAt?.toISOString() ?? null,
    closedAt: c.closedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    columns: c.columns.map((col, i) => ({ id: col.id, order: col.order, ...columns[i] })),
    infoRevision: infoRevision(c),
    columnsRevision: columnsRevision(columns),
    companiesRevision: companiesRevision(c.companies),
    revision: cycleRevision(c, columns, c.companies),
    companies: c.companies.map((cc) => ({
      id: cc.id,
      companyId: cc.companyId,
      companyName: cc.company.name,
      auditorId: cc.auditorId,
      auditorName: cc.auditor?.fullName ?? null,
      auditorActive: cc.auditor?.isActive ?? true,
      status: cc.status,
      openedAt: cc.openedAt?.toISOString() ?? null,
    })),
  };
}

export function listActiveCompanies() {
  return db.company.findMany({
    where: { isActive: true },
    orderBy: { order: "asc" },
    select: { id: true, code: true, name: true, shortName: true },
  });
}

export function listActiveAuditors() {
  return db.user.findMany({
    where: { isActive: true, role: { code: "group_auditor" } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, email: true },
  });
}

/** Lookup rows of one kind, keyed by code (labels, descriptions, icons for status chips). */
export async function getLookups(kind: string) {
  const rows = await db.lookup.findMany({ where: { kind }, orderBy: { order: "asc" } });
  return Object.fromEntries(
    rows.map((r) => [
      r.code,
      { code: r.code, label: r.label, description: r.description, icon: r.icon, color: r.color },
    ]),
  );
}

/** Suggested auditors for a new cycle's companies (see suggestAuditors). */
async function defaultAuditors(tx: Tx): Promise<{ companyId: string; auditorId: string | null }[]> {
  // One after another: a transaction is a single connection, which cannot run queries in parallel (#4).
  const companies = await tx.company.findMany({
    where: { isActive: true },
    orderBy: { order: "asc" },
  });
  const auditors = await tx.user.findMany({
    where: { isActive: true, role: { code: "group_auditor" } },
  });
  const recent = await tx.cycleCompany.findMany({
    where: { auditorId: { not: null } },
    orderBy: [{ cycle: { createdAt: "desc" } }, { cycleId: "desc" }],
    select: { companyId: true, auditorId: true },
  });
  return suggestAuditors(companies, auditors, recent, defaultAuditorEmailByCompany);
}

// ---------- writes ----------

export interface CycleInfoInput {
  year: number;
  title: string;
  startDate: string;
  dueDate: string;
  topMin: number;
  note: string | null;
}

function assertDates(startDate: Date, dueDate: Date) {
  if (!datesInOrder(startDate, dueDate)) {
    throw new HttpError(400, "Due date before start date", mn.cycles.validation.dueBeforeStart);
  }
}

/**
 * Creates a draft: copies the default columns, pins the current reference version, and selects
 * every active company with its suggested auditor (the auditor narrows it down in the wizard).
 */
export async function createCycle(user: AuthUser, input: CycleInfoInput): Promise<{ id: string }> {
  const startDate = fromDateString(input.startDate);
  const dueDate = fromDateString(input.dueDate);
  assertDates(startDate, dueDate);
  return db.$transaction(async (tx) => {
    const ref = await tx.refVersion.findFirst({ where: { isCurrent: true } });
    if (!ref) throw new HttpError(409, "No current reference version", mn.errors.conflict);
    const companies = await defaultAuditors(tx);
    const cycle = await tx.riskCycle.create({
      data: {
        year: input.year,
        title: input.title,
        startDate,
        dueDate,
        topMin: input.topMin,
        note: input.note,
        refVersionId: ref.id,
        createdById: user.id,
        columns: {
          createMany: {
            data: defaultColumns.map((c) => ({
              key: c.key,
              label: c.label,
              section: c.section,
              dataType: c.dataType,
              isRequired: c.isRequired,
              isEnabled: c.isEnabled,
              isSystem: c.isSystem,
              isLocked: c.isLocked,
              order: c.order,
              help: c.help,
            })),
          },
        },
        companies: { createMany: { data: companies.map((c) => ({ ...c, status: "draft" })) } },
      },
    });
    await audit(tx, user, { entityId: cycle.id, action: "create", toStatus: "draft" });
    return { id: cycle.id };
  });
}

/** Partial update of the basic info. Open cycles accept only due date and note. */
export async function updateCycleInfo(
  user: AuthUser,
  id: string,
  patch: Partial<CycleInfoInput>,
  revision: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const status = await lockCycle(tx, id);
    const current = await tx.riskCycle.findUniqueOrThrow({ where: { id } });
    if (status !== "closed") assertRevision(revision, infoRevision(current));
    const currentValues: Record<InfoField, unknown> = {
      year: current.year,
      title: current.title,
      startDate: toDateString(current.startDate),
      dueDate: toDateString(current.dueDate),
      topMin: current.topMin,
      note: current.note,
    };
    const changed = (Object.keys(patch) as InfoField[]).filter(
      (k) => patch[k] !== undefined && patch[k] !== currentValues[k],
    );
    if (changed.length === 0) {
      assertInfoEditable(status, []); // a no-op on a closed cycle is still refused
      return;
    }
    assertInfoEditable(status, changed);
    const startDate = fromDateString(patch.startDate ?? (currentValues.startDate as string));
    const dueDate = fromDateString(patch.dueDate ?? (currentValues.dueDate as string));
    assertDates(startDate, dueDate);
    await tx.riskCycle.update({
      where: { id },
      data: {
        ...(patch.year !== undefined && { year: patch.year }),
        ...(patch.title !== undefined && { title: patch.title }),
        ...(patch.startDate !== undefined && { startDate }),
        ...(patch.dueDate !== undefined && { dueDate }),
        ...(patch.topMin !== undefined && { topMin: patch.topMin }),
        ...(patch.note !== undefined && { note: patch.note }),
      },
    });
    await audit(tx, user, {
      entityId: id,
      action: "update",
      comment: `info: ${changed.join(",")}`,
    });
  });
}

/** Replaces the column list (order = position). Draft only. */
export async function replaceColumns(
  user: AuthUser,
  id: string,
  input: ColumnInput[],
  revision: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    assertDraft(await lockCycle(tx, id));
    const existing = (
      await tx.cycleColumn.findMany({ where: { cycleId: id }, orderBy: { order: "asc" } })
    ).map(toColumnSpec);
    assertRevision(revision, columnsRevision(existing));
    const system = existing.filter((c) => c.isSystem);
    const merged = mergeColumns(input, system);
    const errors = validateColumns(merged, system);
    if (errors.length) {
      throw new HttpError(400, "Invalid columns", mn.errors.invalidInput, errors);
    }
    await tx.cycleColumn.deleteMany({ where: { cycleId: id } });
    await tx.cycleColumn.createMany({
      data: merged.map((c, i) => ({
        cycleId: id,
        key: c.key,
        label: c.label,
        section: c.section,
        dataType: c.dataType,
        isRequired: c.isRequired,
        isEnabled: c.isEnabled,
        isSystem: c.isSystem,
        isLocked: c.isLocked,
        order: i + 1,
        options: c.options ? (c.options as unknown as Prisma.InputJsonValue) : undefined,
        help: c.help,
      })),
    });
    await audit(tx, user, { entityId: id, action: "update", comment: "columns" });
  });
}

export interface CompanyAssignment {
  companyId: string;
  auditorId: string | null;
}

/**
 * Sets the participating companies and their auditors. While draft the set may change; once open
 * only auditors may change; a closed cycle refuses.
 */
export async function replaceCompanies(
  user: AuthUser,
  id: string,
  input: CompanyAssignment[],
  revision: string,
): Promise<void> {
  const v = mn.cycles.validation;
  const ids = input.map((c) => c.companyId);
  if (new Set(ids).size !== ids.length) {
    throw new HttpError(400, "Duplicate company", mn.errors.invalidInput, [v.duplicateCompany]);
  }
  await db.$transaction(async (tx) => {
    const status = await lockCycle(tx, id);
    const current = await tx.cycleCompany.findMany({ where: { cycleId: id } });
    assertCompanyChangeAllowed(
      status,
      current.map((c) => c.companyId),
      ids,
    );
    assertRevision(revision, companiesRevision(current));
    const currentIds = new Set(current.map((c) => c.companyId));
    const added = ids.filter((cid) => !currentIds.has(cid));
    if (added.length) {
      const found = await tx.company.count({ where: { id: { in: added }, isActive: true } });
      if (found !== added.length) {
        throw new HttpError(400, "Unknown company", mn.errors.invalidInput, [v.unknownCompany]);
      }
    }
    // Only newly assigned auditors must be active: keeping an assignment whose auditor has since
    // been deactivated must not block saving the rest of the tab.
    const assigned = new Map(current.map((c) => [c.companyId, c.auditorId]));
    const auditorIds = [
      ...new Set(
        input
          .filter((c) => c.auditorId !== null && assigned.get(c.companyId) !== c.auditorId)
          .map((c) => c.auditorId as string),
      ),
    ];
    if (auditorIds.length) {
      const found = await tx.user.count({
        where: { id: { in: auditorIds }, isActive: true, role: { code: "group_auditor" } },
      });
      if (found !== auditorIds.length) {
        throw new HttpError(400, "Unknown auditor", mn.errors.invalidInput, [v.unknownAuditor]);
      }
    }
    const keep = new Set(ids);
    const removed = current.filter((c) => !keep.has(c.companyId)).map((c) => c.id);
    if (removed.length) await tx.cycleCompany.deleteMany({ where: { id: { in: removed } } });
    for (const c of input) {
      if (currentIds.has(c.companyId)) {
        await tx.cycleCompany.update({
          where: { cycleId_companyId: { cycleId: id, companyId: c.companyId } },
          data: { auditorId: c.auditorId },
        });
      } else {
        await tx.cycleCompany.create({
          data: { cycleId: id, companyId: c.companyId, auditorId: c.auditorId, status: "draft" },
        });
      }
    }
    await audit(tx, user, { entityId: id, action: "update", comment: "companies" });
  });
}

/** Deletes a draft (its columns and company rows cascade). */
export async function deleteCycle(user: AuthUser, id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    assertDraft(await lockCycle(tx, id));
    await tx.riskCycle.delete({ where: { id } });
    await audit(tx, user, { entityId: id, action: "delete", fromStatus: "draft" });
  });
}

/**
 * Publishes a draft: the cycle becomes open with sent_at, every company row becomes open with
 * opened_at, and the columns, reference version and company set are frozen from then on.
 */
export async function publishCycle(user: AuthUser, id: string, revision: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const status = await lockCycle(tx, id);
    // Separate statements, one after another: sibling relations of one `include` would be sent in
    // parallel on the transaction's single connection (#4).
    const cycle = {
      ...(await tx.riskCycle.findUniqueOrThrow({ where: { id } })),
      columns: await tx.cycleColumn.findMany({ where: { cycleId: id }, orderBy: { order: "asc" } }),
      companies: await tx.cycleCompany.findMany({ where: { cycleId: id } }),
    };
    // The confirmation was given for what the auditor saw: refuse if it changed meanwhile.
    if (status === "draft") {
      assertRevision(
        revision,
        cycleRevision(cycle, cycle.columns.map(toColumnSpec), cycle.companies),
      );
    }
    assertPublishable({
      status,
      startDate: cycle.startDate,
      dueDate: cycle.dueDate,
      companyCount: cycle.companies.length,
      columns: cycle.columns.map(toColumnSpec),
    });
    const now = new Date();
    await tx.riskCycle.update({ where: { id }, data: { status: "open", sentAt: now } });
    await tx.cycleCompany.updateMany({
      where: { cycleId: id },
      data: { status: "open", openedAt: now },
    });
    await audit(tx, user, {
      entityId: id,
      action: "publish",
      fromStatus: "draft",
      toStatus: "open",
    });
    await tx.auditLog.createMany({
      data: cycle.companies.map((cc) => ({
        entity: "cycle_company",
        entityId: cc.id,
        action: "status_change",
        fromStatus: cc.status,
        toStatus: "open",
        userId: user.id,
        at: now,
      })),
    });
  });
}

/** Closes an open cycle: every register becomes read-only. */
export async function closeCycle(user: AuthUser, id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    assertCanClose(await lockCycle(tx, id));
    await tx.riskCycle.update({ where: { id }, data: { status: "closed", closedAt: new Date() } });
    await audit(tx, user, {
      entityId: id,
      action: "close",
      fromStatus: "open",
      toStatus: "closed",
    });
  });
}
