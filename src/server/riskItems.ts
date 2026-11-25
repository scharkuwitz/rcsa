import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { mn } from "@/lib/i18n/mn";
import { auditRegister, lockRegister, toRegisterItem, type RegisterItem } from "./cycleCompanies";
import { fromDateString, toColumnSpec } from "./cycles";
import { HttpError, type AuthUser } from "./guards";
import {
  assertCanWrite,
  assertTransition,
  customValueErrors,
  type ItemValues,
} from "./registerRules";
import { computeScore } from "./scoring";

type Tx = Prisma.TransactionClient;

const itemNotFound = () => new HttpError(404, "Item not found", mn.errors.notFound);

/** The register an item belongs to (404 when the item does not exist). */
async function registerOf(tx: Tx, itemId: string): Promise<string> {
  const item = await tx.riskItem.findUnique({
    where: { id: itemId },
    select: { cycleCompanyId: true },
  });
  if (!item) throw itemNotFound();
  return item.cycleCompanyId;
}

/**
 * Adds an empty item with the next № (the register row is locked, so two creates cannot take the
 * same one). The first item moves the register from open to in_progress in the same transaction.
 */
export async function createItem(
  user: AuthUser,
  ccId: string,
): Promise<{ item: RegisterItem; status: string }> {
  return db.$transaction(async (tx) => {
    const reg = await lockRegister(tx, ccId);
    assertCanWrite(user, reg);
    const max = await tx.riskItem.aggregate({
      where: { cycleCompanyId: ccId },
      _max: { seq: true },
    });
    const seq = (max._max.seq ?? 0) + 1;
    const item = await tx.riskItem.create({
      data: { cycleCompanyId: ccId, seq, updatedById: user.id },
    });
    await auditRegister(tx, user, {
      entity: "risk_item",
      entityId: item.id,
      action: "create",
      comment: `cycle_company=${ccId}; №${seq}`,
    });
    let status = reg.status;
    if (status === "open") {
      assertTransition("open", "in_progress");
      await tx.cycleCompany.update({ where: { id: ccId }, data: { status: "in_progress" } });
      await auditRegister(tx, user, {
        entity: "cycle_company",
        entityId: ccId,
        action: "status_change",
        fromStatus: "open",
        toStatus: "in_progress",
      });
      status = "in_progress";
    }
    return { item: toRegisterItem(item), status };
  });
}

export type ItemPatch = Partial<ItemValues>;

/**
 * Autosave: a partial update. Required fields are not checked here (submit does that); references
 * must belong to the cycle's reference version, custom values must fit their columns, and the
 * score is recomputed on the server. `updatedAt` is the value the client last saw: a newer one on
 * the server means someone else saved meanwhile, which is a 409.
 */
export async function updateItem(
  user: AuthUser,
  itemId: string,
  patch: ItemPatch,
  updatedAt: string,
): Promise<RegisterItem> {
  return db.$transaction(async (tx) => {
    const reg = await lockRegister(tx, await registerOf(tx, itemId));
    assertCanWrite(user, reg);
    const current = await tx.riskItem.findUnique({ where: { id: itemId } });
    if (!current) throw itemNotFound();
    if (current.updatedAt.toISOString() !== updatedAt) {
      throw new HttpError(409, "Stale item", mn.register.validation.stale);
    }
    const { dueDate, customValues: customPatch, ...plain } = patch;
    const v = mn.register.validation;
    if (patch.typeId) {
      const n = await tx.refRiskType.count({
        where: { id: patch.typeId, refVersionId: reg.refVersionId },
      });
      if (!n) throw new HttpError(400, "Unknown risk type", mn.errors.invalidInput, [v.badRef]);
    }
    if (patch.responseTypeId) {
      const n = await tx.refResponseType.count({
        where: { id: patch.responseTypeId, refVersionId: reg.refVersionId },
      });
      if (!n) throw new HttpError(400, "Unknown response type", mn.errors.invalidInput, [v.badRef]);
    }
    let customValues: Record<string, unknown> | undefined;
    if (customPatch) {
      const columns = (
        await tx.cycleColumn.findMany({ where: { cycleId: reg.cycleId, section: "custom" } })
      ).map(toColumnSpec);
      const errors = customValueErrors(columns, customPatch);
      if (errors.length) {
        throw new HttpError(400, "Invalid custom values", mn.errors.invalidInput, errors);
      }
      customValues = { ...toRegisterItem(current).customValues };
      for (const [k, val] of Object.entries(customPatch)) {
        if (val === null) delete customValues[k];
        else customValues[k] = val;
      }
    }
    const likelihood = patch.likelihood !== undefined ? patch.likelihood : current.likelihood;
    const impact = patch.impact !== undefined ? patch.impact : current.impact;
    let score: { level: number | null; rank: number | null; grade: string | null } = {
      level: null,
      rank: null,
      grade: null,
    };
    if (likelihood != null && impact != null) {
      const cells = await tx.refMatrixCell.findMany({ where: { refVersionId: reg.refVersionId } });
      score = computeScore({ matrixCells: cells }, likelihood, impact);
    }
    const updated = await tx.riskItem.update({
      where: { id: itemId },
      data: {
        ...plain,
        ...(dueDate !== undefined && {
          dueDate: dueDate === null ? null : fromDateString(dueDate),
        }),
        ...(customValues && { customValues: customValues as Prisma.InputJsonValue }),
        level: score.level,
        rank: score.rank,
        grade: score.grade,
        updatedById: user.id,
      },
    });
    return toRegisterItem(updated);
  });
}

/** Deletes an item while the register is still writable. */
export async function deleteItem(user: AuthUser, itemId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const ccId = await registerOf(tx, itemId);
    const reg = await lockRegister(tx, ccId);
    assertCanWrite(user, reg);
    const item = await tx.riskItem.findUnique({ where: { id: itemId }, select: { seq: true } });
    if (!item) throw itemNotFound();
    await tx.riskItem.delete({ where: { id: itemId } });
    await auditRegister(tx, user, {
      entity: "risk_item",
      entityId: itemId,
      action: "delete",
      comment: `cycle_company=${ccId}; №${item.seq}`,
    });
  });
}
