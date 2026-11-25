import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ulaanbaatarDate } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import type { ColumnSpec, CycleStatus } from "./cycleRules";
import { toColumnSpec, toDateString } from "./cycles";
import { HttpError, type AuthUser } from "./guards";
import {
  assertCanRead,
  assertCanWrite,
  assertTransition,
  canWrite,
  isOverdue,
  submitErrors,
  type ItemValues,
  type RegisterScope,
} from "./registerRules";

type Tx = Prisma.TransactionClient;

export const registerNotFound = () => new HttpError(404, "Register not found", mn.errors.notFound);

/** An item as the register screen and the API show it. */
export interface RegisterItem extends ItemValues {
  id: string;
  seq: number;
  level: number | null;
  rank: number | null;
  grade: string | null;
  /** The concurrency token: an edit names the value it was made from. */
  updatedAt: string;
}

export function toRegisterItem(r: {
  id: string;
  seq: number;
  dept: string;
  typeId: string | null;
  risk: string;
  cause: string;
  description: string;
  currentControl: string;
  likelihood: number | null;
  impact: number | null;
  level: number | null;
  rank: number | null;
  grade: string | null;
  responseTypeId: string | null;
  action: string;
  owner: string;
  dueDate: Date | null;
  isTop: boolean;
  customValues: Prisma.JsonValue;
  updatedAt: Date;
}): RegisterItem {
  const custom = r.customValues;
  return {
    id: r.id,
    seq: r.seq,
    dept: r.dept,
    typeId: r.typeId,
    risk: r.risk,
    cause: r.cause,
    description: r.description,
    currentControl: r.currentControl,
    likelihood: r.likelihood,
    impact: r.impact,
    level: r.level,
    rank: r.rank,
    grade: r.grade,
    responseTypeId: r.responseTypeId,
    action: r.action,
    owner: r.owner,
    dueDate: r.dueDate ? toDateString(r.dueDate) : null,
    isTop: r.isTop,
    customValues:
      custom && typeof custom === "object" && !Array.isArray(custom)
        ? (custom as Record<string, unknown>)
        : {},
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** The locked register an item write or a submit works on. */
export interface LockedRegister extends RegisterScope {
  id: string;
  cycleId: string;
  topMin: number;
  refVersionId: string;
}

/**
 * Locks a register for the rest of the transaction: the cycle row in share mode (so publish, close
 * and cycle edits wait) and then the company row exclusively (so item writes and the submit of one
 * register run one at a time). Same order as publishCycle (cycle, then company rows): no deadlock.
 */
export async function lockRegister(tx: Tx, ccId: string): Promise<LockedRegister> {
  const head = await tx.cycleCompany.findUnique({ where: { id: ccId }, select: { cycleId: true } });
  if (!head) throw registerNotFound();
  const cycles = await tx.$queryRaw<
    { status: string; top_min: number; ref_version_id: string }[]
  >`SELECT status, top_min, ref_version_id FROM risk_cycles WHERE id = ${head.cycleId} FOR SHARE`;
  const rows = await tx.$queryRaw<{ company_id: string; status: string }[]>`
    SELECT company_id, status FROM cycle_companies WHERE id = ${ccId} FOR UPDATE`;
  if (!cycles.length || !rows.length) throw registerNotFound();
  return {
    id: ccId,
    cycleId: head.cycleId,
    companyId: rows[0].company_id,
    status: rows[0].status,
    cycleStatus: cycles[0].status as CycleStatus,
    topMin: cycles[0].top_min,
    refVersionId: cycles[0].ref_version_id,
  };
}

export function auditRegister(
  tx: Tx,
  user: AuthUser,
  entry: {
    entity: "cycle_company" | "risk_item";
    entityId: string;
    action: string;
    fromStatus?: string;
    toStatus?: string;
    comment?: string;
  },
) {
  return tx.auditLog.create({ data: { ...entry, userId: user.id } });
}

// ---------- reads ----------

export interface CompanyCycleCard {
  id: string;
  cycleId: string;
  cycleTitle: string;
  year: number;
  cycleStatus: CycleStatus;
  companyName: string;
  status: string;
  dueDate: string;
  topMin: number;
  topCount: number;
  itemCount: number;
  openedAt: string | null;
  submittedAt: string | null;
  overdue: boolean;
}

/**
 * The registers a user may open, newest cycle first: a risk manager sees their own company's
 * registers of published cycles; an auditor sees every published register.
 */
export async function listRegisters(user: AuthUser): Promise<CompanyCycleCard[]> {
  if (user.role === "risk_manager" && !user.companyId) return [];
  const where: Prisma.CycleCompanyWhereInput = {
    status: { not: "draft" },
    cycle: { status: { not: "draft" } },
    ...(user.role === "risk_manager" ? { companyId: user.companyId! } : {}),
  };
  const rows = await db.cycleCompany.findMany({
    where,
    include: {
      cycle: true,
      company: { select: { name: true, order: true } },
      _count: { select: { items: true } },
    },
    orderBy: [{ cycle: { year: "desc" } }, { cycle: { createdAt: "desc" } }],
  });
  const tops = await db.riskItem.groupBy({
    by: ["cycleCompanyId"],
    where: { cycleCompanyId: { in: rows.map((r) => r.id) }, isTop: true },
    _count: { _all: true },
  });
  const topBy = new Map(tops.map((t) => [t.cycleCompanyId, t._count._all]));
  const today = ulaanbaatarDate();
  return rows.map((r) => {
    const dueDate = toDateString(r.cycle.dueDate);
    return {
      id: r.id,
      cycleId: r.cycleId,
      cycleTitle: r.cycle.title,
      year: r.cycle.year,
      cycleStatus: r.cycle.status as CycleStatus,
      companyName: r.company.name,
      status: r.status,
      dueDate,
      topMin: r.cycle.topMin,
      topCount: topBy.get(r.id) ?? 0,
      itemCount: r._count.items,
      openedAt: r.openedAt?.toISOString() ?? null,
      submittedAt: r.submittedAt?.toISOString() ?? null,
      overdue: isOverdue(dueDate, r.status, today),
    };
  });
}

export interface RefData {
  riskTypes: { id: string; code: string; label: string; description: string }[];
  responseTypes: { id: string; code: string; label: string; description: string }[];
  scales: { kind: string; score: number; label: string; description: string }[];
  matrixCells: { likelihood: number; impact: number; rank: number; gradeCode: string }[];
  grades: { code: string; label: string; description: string; color: string }[];
}

export interface RegisterData {
  id: string;
  status: string;
  companyId: string;
  companyName: string;
  openedAt: string | null;
  submittedAt: string | null;
  cycle: {
    id: string;
    title: string;
    year: number;
    status: CycleStatus;
    dueDate: string;
    topMin: number;
  };
  /** Enabled columns in display order. */
  columns: ColumnSpec[];
  items: RegisterItem[];
  ref: RefData;
  overdue: boolean;
  /** Whether this user may change the register now. */
  writable: boolean;
  /** Changes whenever the status or any item changes: the screen reloads its state on a new one. */
  revision: string;
}

async function loadRef(tx: Tx, refVersionId: string): Promise<RefData> {
  const where = { refVersionId };
  const pick = { id: true, code: true, label: true, description: true } as const;
  return {
    riskTypes: await tx.refRiskType.findMany({ where, select: pick, orderBy: { order: "asc" } }),
    responseTypes: await tx.refResponseType.findMany({
      where,
      select: pick,
      orderBy: { order: "asc" },
    }),
    scales: await tx.refScale.findMany({
      where,
      select: { kind: true, score: true, label: true, description: true },
      orderBy: [{ kind: "asc" }, { score: "asc" }],
    }),
    matrixCells: await tx.refMatrixCell.findMany({
      where,
      select: { likelihood: true, impact: true, rank: true, gradeCode: true },
    }),
    grades: await tx.refGrade.findMany({
      where,
      select: { code: true, label: true, description: true, color: true },
    }),
  };
}

/** One register with its columns, items and reference data, read on one snapshot. */
export async function getRegister(user: AuthUser, ccId: string): Promise<RegisterData> {
  // Repeatable read: every statement sees the same snapshot. They run one after another, since a
  // transaction is a single connection (#4).
  const data = await db.$transaction(
    async (tx) => {
      const cc = await tx.cycleCompany.findUnique({
        where: { id: ccId },
        include: { company: { select: { name: true } } },
      });
      if (!cc) throw registerNotFound();
      const cycle = await tx.riskCycle.findUniqueOrThrow({ where: { id: cc.cycleId } });
      const scope: RegisterScope = {
        companyId: cc.companyId,
        status: cc.status,
        cycleStatus: cycle.status as CycleStatus,
      };
      assertCanRead(user, scope);
      const columns = await tx.cycleColumn.findMany({
        where: { cycleId: cycle.id, isEnabled: true },
        orderBy: { order: "asc" },
      });
      const items = await tx.riskItem.findMany({
        where: { cycleCompanyId: ccId },
        orderBy: { seq: "asc" },
      });
      const ref = await loadRef(tx, cycle.refVersionId);
      return { cc, cycle, scope, columns, items, ref };
    },
    { isolationLevel: "RepeatableRead" },
  );
  const { cc, cycle, scope } = data;
  const items = data.items.map(toRegisterItem);
  const dueDate = toDateString(cycle.dueDate);
  return {
    id: cc.id,
    status: cc.status,
    companyId: cc.companyId,
    companyName: cc.company.name,
    openedAt: cc.openedAt?.toISOString() ?? null,
    submittedAt: cc.submittedAt?.toISOString() ?? null,
    cycle: {
      id: cycle.id,
      title: cycle.title,
      year: cycle.year,
      status: scope.cycleStatus,
      dueDate,
      topMin: cycle.topMin,
    },
    columns: data.columns.map(toColumnSpec),
    items,
    ref: data.ref,
    overdue: isOverdue(dueDate, cc.status, ulaanbaatarDate()),
    writable: canWrite(user, scope),
    revision: createHash("sha256")
      .update(JSON.stringify([cc.status, scope.cycleStatus, items.map((i) => [i.id, i.updatedAt])]))
      .digest("base64url")
      .slice(0, 22),
  };
}

// ---------- submit ----------

/**
 * in_progress → sent, when every rule holds: at least one item, required columns filled and enough
 * TOP items. Otherwise a 400 lists every problem (by item № and column) in Mongolian.
 */
export async function submitRegister(user: AuthUser, ccId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const reg = await lockRegister(tx, ccId);
    assertCanWrite(user, reg);
    const columns = (
      await tx.cycleColumn.findMany({ where: { cycleId: reg.cycleId, isEnabled: true } })
    ).map(toColumnSpec);
    const items = (await tx.riskItem.findMany({ where: { cycleCompanyId: ccId } })).map(
      toRegisterItem,
    );
    const errors = submitErrors({ items, columns, topMin: reg.topMin });
    if (errors.length) {
      throw new HttpError(
        400,
        "Register is not ready to submit",
        mn.register.validation.submitFailed,
        errors,
      );
    }
    assertTransition(reg.status, "sent");
    await tx.cycleCompany.update({
      where: { id: ccId },
      data: { status: "sent", submittedAt: new Date() },
    });
    await auditRegister(tx, user, {
      entity: "cycle_company",
      entityId: ccId,
      action: "submit",
      fromStatus: reg.status,
      toStatus: "sent",
    });
  });
}
