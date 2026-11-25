import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getRegister, listRegisters, submitRegister } from "@/server/cycleCompanies";
import {
  closeCycle,
  createCycle,
  getCycle,
  publishCycle,
  replaceColumns,
  replaceCompanies,
} from "@/server/cycles";
import { HttpError, type AuthUser } from "@/server/guards";
import { createItem, deleteItem, updateItem } from "@/server/riskItems";
import { overlaps, unwatchOverlappingQueries, watchOverlappingQueries } from "./pg-overlap";

// Runs the register services against the seeded dev DB. Every cycle it creates is removed
// afterwards, with the audit rows of the cycle, its registers and its items.
const created: string[] = [];
let auditor: AuthUser;
let manager: AuthUser; // risk manager of Макс импекс
let otherManager: AuthUser; // risk manager of another company

async function asUser(email: string): Promise<AuthUser> {
  const u = await db.user.findUniqueOrThrow({ where: { email }, include: { role: true } });
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    role: u.role.code as AuthUser["role"],
    companyId: u.companyId,
  };
}

async function statusOf(p: Promise<unknown>): Promise<number | null> {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof HttpError) return e.status;
    throw e;
  }
}

async function errorOf(p: Promise<unknown>): Promise<HttpError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof HttpError) return e;
    throw e;
  }
  throw new Error("expected an HttpError");
}

/**
 * A published cycle with the manager's company (and optionally a custom select column) and
 * top_min 2. Returns the cycle id and the manager's register id.
 */
async function publishedCycle(opts: { topMin?: number; customSelect?: boolean } = {}) {
  const { id } = await createCycle(auditor, {
    year: 2099,
    title: "Бүртгэлийн тест",
    startDate: "2099-01-01",
    dueDate: "2099-02-01",
    topMin: opts.topMin ?? 2,
    note: null,
  });
  created.push(id);
  let c = await getCycle(id);
  if (opts.customSelect) {
    const columns = c.columns.map((col) => ({
      key: col.key,
      label: col.label,
      dataType: col.dataType,
      isRequired: col.isRequired,
      isEnabled: col.isEnabled,
      options: col.options,
      help: col.help,
    }));
    columns.push({
      key: "custom_kind",
      label: "Ангилал",
      dataType: "select",
      isRequired: true,
      isEnabled: true,
      options: [
        { code: "o1", label: "Үндсэн" },
        { code: "o2", label: "Туслах" },
      ],
      help: null,
    });
    await replaceColumns(auditor, id, columns, c.columnsRevision);
    c = await getCycle(id);
  }
  const companyIds = [manager.companyId!, otherManager.companyId!];
  await replaceCompanies(
    auditor,
    id,
    companyIds.map((companyId) => ({ companyId, auditorId: auditor.id })),
    c.companiesRevision,
  );
  await publishCycle(auditor, id, (await getCycle(id)).revision);
  const ccs = await db.cycleCompany.findMany({ where: { cycleId: id } });
  const ccId = ccs.find((cc) => cc.companyId === manager.companyId)!.id;
  const otherCcId = ccs.find((cc) => cc.companyId === otherManager.companyId)!.id;
  return { id, ccId, otherCcId };
}

async function filledItem(ccId: string, isTop: boolean) {
  const reg = await getRegister(manager, ccId);
  const { item } = await createItem(manager, ccId);
  return updateItem(
    manager,
    item.id,
    {
      dept: "Санхүүгийн алба",
      typeId: reg.ref.riskTypes[0].id,
      risk: "Мөнгөн гүйлгээний алдаа",
      cause: "Гар ажиллагаа",
      likelihood: 4,
      impact: 3,
      responseTypeId: reg.ref.responseTypes[0].id,
      action: "Автоматжуулах",
      owner: "Ерөнхий нягтлан",
      isTop,
    },
    item.updatedAt,
  );
}

beforeAll(async () => {
  watchOverlappingQueries();
  auditor = await asUser("auditor1@max.test");
  manager = await asUser("rm.max_impex@max.test");
  const other = await db.user.findFirstOrThrow({
    where: {
      role: { code: "risk_manager" },
      companyId: { not: manager.companyId },
      isActive: true,
    },
  });
  otherManager = await asUser(other.email);
});

// No query may start on a connection that is still running another one (issue #4).
afterEach(() => {
  const seen = overlaps.splice(0);
  expect(seen, "queries sent in parallel on one connection").toEqual([]);
});

afterAll(async () => {
  unwatchOverlappingQueries();
  const ccs = await db.cycleCompany.findMany({ where: { cycleId: { in: created } } });
  const items = await db.riskItem.findMany({
    where: { cycleCompanyId: { in: ccs.map((c) => c.id) } },
  });
  const ccIds = ccs.map((c) => c.id);
  const deletedItems = await db.auditLog.findMany({
    where: {
      entity: "risk_item",
      OR: ccIds.map((id) => ({ comment: { startsWith: `cycle_company=${id};` } })),
    },
  });
  await db.auditLog.deleteMany({
    where: {
      entityId: {
        in: [
          ...created,
          ...ccIds,
          ...items.map((i) => i.id),
          ...deletedItems.map((l) => l.entityId),
        ],
      },
    },
  });
  await db.riskCycle.deleteMany({ where: { id: { in: created } } });
  await db.$disconnect();
});

describe("register service", () => {
  it("lists only published registers, a risk manager only their own", async () => {
    const { id, ccId } = await publishedCycle();
    const mine = await listRegisters(manager);
    const card = mine.find((r) => r.id === ccId)!;
    expect(card).toMatchObject({ status: "open", topCount: 0, itemCount: 0, topMin: 2 });
    expect(mine.every((r) => r.cycleStatus !== "draft")).toBe(true);
    expect((await listRegisters(otherManager)).some((r) => r.id === ccId)).toBe(false);
    expect((await listRegisters(auditor)).filter((r) => r.cycleId === id)).toHaveLength(2);

    const draft = await createCycle(auditor, {
      year: 2099,
      title: "Ноорог",
      startDate: "2099-01-01",
      dueDate: "2099-02-01",
      topMin: 1,
      note: null,
    });
    created.push(draft.id);
    expect((await listRegisters(manager)).some((r) => r.cycleId === draft.id)).toBe(false);
    const draftCc = await db.cycleCompany.findFirstOrThrow({
      where: { cycleId: draft.id, companyId: manager.companyId! },
    });
    expect(await statusOf(getRegister(manager, draftCc.id))).toBe(404);
    expect(await statusOf(createItem(manager, draftCc.id))).toBe(404);
    expect((await getRegister(auditor, draftCc.id)).status).toBe("draft");
  });

  it("creates the first item and moves the register to in_progress in the same transaction", async () => {
    const { ccId } = await publishedCycle();
    const { item, status } = await createItem(manager, ccId);
    expect(status).toBe("in_progress");
    expect(item.seq).toBe(1);
    const second = await createItem(manager, ccId);
    expect(second.item.seq).toBe(2);
    expect(second.status).toBe("in_progress");
    const logs = await db.auditLog.findMany({ where: { entityId: ccId }, orderBy: { at: "asc" } });
    expect(logs.map((l) => [l.action, l.fromStatus, l.toStatus])).toEqual([
      ["status_change", "draft", "open"],
      ["status_change", "open", "in_progress"],
    ]);
    const itemLogs = await db.auditLog.findMany({
      where: { entity: "risk_item", entityId: { in: [item.id, second.item.id] } },
    });
    expect(itemLogs.map((l) => l.action)).toEqual(["create", "create"]);
  });

  it("numbers concurrent creates without gaps or duplicates", async () => {
    const { ccId } = await publishedCycle();
    const results = await Promise.all(Array.from({ length: 5 }, () => createItem(manager, ccId)));
    expect(results.map((r) => r.item.seq).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("autosaves partial changes, scores on the server and refuses stale updates", async () => {
    const { ccId } = await publishedCycle();
    const { item } = await createItem(manager, ccId);
    const a = await updateItem(manager, item.id, { risk: "Эрсдэл", likelihood: 3 }, item.updatedAt);
    expect(a).toMatchObject({ risk: "Эрсдэл", likelihood: 3, level: null, rank: null });
    const b = await updateItem(manager, item.id, { impact: 3 }, a.updatedAt);
    expect(b).toMatchObject({ level: 9, rank: 13, grade: "M" }); // matrix L3/I3 = M13
    const c = await updateItem(manager, item.id, { likelihood: 5, impact: 5 }, b.updatedAt);
    expect(c).toMatchObject({ level: 25, rank: 25, grade: "C" });
    // an edit from the older copy is a conflict, and changes nothing
    expect(await statusOf(updateItem(manager, item.id, { risk: "x" }, b.updatedAt))).toBe(409);
    expect((await db.riskItem.findUniqueOrThrow({ where: { id: item.id } })).risk).toBe("Эрсдэл");
    const d = await updateItem(manager, item.id, { impact: null }, c.updatedAt);
    expect(d).toMatchObject({ level: null, rank: null, grade: null });
    // autosave does not write an audit row per edit
    expect(await db.auditLog.count({ where: { entityId: item.id } })).toBe(1);
  });

  it("checks references and custom values against the cycle", async () => {
    const { ccId } = await publishedCycle({ customSelect: true });
    const { item } = await createItem(manager, ccId);
    const bad = await errorOf(updateItem(manager, item.id, { typeId: "nope" }, item.updatedAt));
    expect(bad.status).toBe(400);
    const responseAsType = (await getRegister(manager, ccId)).ref.responseTypes[0].id;
    expect(
      await statusOf(updateItem(manager, item.id, { typeId: responseAsType }, item.updatedAt)),
    ).toBe(400);
    const opt = await errorOf(
      updateItem(manager, item.id, { customValues: { custom_kind: "o9" } }, item.updatedAt),
    );
    expect(opt.details).toEqual(['"Ангилал" баганад ийм сонголт алга']);
    const unknown = await errorOf(
      updateItem(manager, item.id, { customValues: { custom_none: "x" } }, item.updatedAt),
    );
    expect(unknown.status).toBe(400);
    const ok = await updateItem(
      manager,
      item.id,
      { customValues: { custom_kind: "o2" } },
      item.updatedAt,
    );
    expect(ok.customValues).toEqual({ custom_kind: "o2" });
    const cleared = await updateItem(
      manager,
      item.id,
      { customValues: { custom_kind: null } },
      ok.updatedAt,
    );
    expect(cleared.customValues).toEqual({});
  });

  it("only the company's risk manager may write", async () => {
    const { ccId, otherCcId } = await publishedCycle();
    const { item } = await createItem(manager, ccId);
    expect(await statusOf(createItem(auditor, ccId))).toBe(403);
    expect(await statusOf(createItem(otherManager, ccId))).toBe(403);
    expect(await statusOf(getRegister(otherManager, ccId))).toBe(403);
    expect(await statusOf(updateItem(otherManager, item.id, { risk: "x" }, item.updatedAt))).toBe(
      403,
    );
    expect(await statusOf(deleteItem(otherManager, item.id))).toBe(403);
    expect(await statusOf(submitRegister(otherManager, ccId))).toBe(403);
    expect(await statusOf(getRegister(manager, otherCcId))).toBe(403);
  });

  it("deletes an item with an audit row", async () => {
    const { ccId } = await publishedCycle();
    const { item } = await createItem(manager, ccId);
    await deleteItem(manager, item.id);
    expect(await db.riskItem.count({ where: { id: item.id } })).toBe(0);
    const logs = await db.auditLog.findMany({ where: { entityId: item.id } });
    expect(logs.map((l) => l.action).sort()).toEqual(["create", "delete"]);
    expect(await statusOf(deleteItem(manager, item.id))).toBe(404);
  });

  it("submit lists every problem, then sends, and the register becomes read-only", async () => {
    const { ccId } = await publishedCycle({ topMin: 2 });
    // open, no items yet
    const none = await errorOf(submitRegister(manager, ccId));
    expect(none.status).toBe(400);
    expect(none.details).toEqual([
      "Дор хаяж нэг эрсдэл бүртгэнэ үү",
      "ТОП эрсдэл дор хаяж 2 байх ёстой (одоо 0)",
    ]);
    const first = await filledItem(ccId, true);
    const { item: blank } = await createItem(manager, ccId);
    const e = await errorOf(submitRegister(manager, ccId));
    expect(e.details).toContain('№2: "Эрсдэл" бөглөөгүй байна');
    expect(e.details).toContain('№2: "Магадлал" бөглөөгүй байна');
    expect(e.details).toContain("ТОП эрсдэл дор хаяж 2 байх ёстой (одоо 1)");
    await deleteItem(manager, blank.id);
    await filledItem(ccId, true);

    await submitRegister(manager, ccId);
    const reg = await getRegister(manager, ccId);
    expect(reg.status).toBe("sent");
    expect(reg.submittedAt).toBeTruthy();
    expect(reg.writable).toBe(false);
    const log = await db.auditLog.findFirstOrThrow({ where: { entityId: ccId, action: "submit" } });
    expect([log.fromStatus, log.toStatus]).toEqual(["in_progress", "sent"]);

    // every write is now a 409
    expect(await statusOf(createItem(manager, ccId))).toBe(409);
    expect(await statusOf(updateItem(manager, first.id, { risk: "x" }, first.updatedAt))).toBe(409);
    expect(await statusOf(deleteItem(manager, first.id))).toBe(409);
    expect(await statusOf(submitRegister(manager, ccId))).toBe(409);
    // the auditor still reads it
    expect((await getRegister(auditor, ccId)).items).toHaveLength(2);
  });

  it("a closed cycle refuses every write, whatever the register status", async () => {
    const { id, ccId } = await publishedCycle();
    const { item } = await createItem(manager, ccId);
    await closeCycle(auditor, id);
    expect(await statusOf(createItem(manager, ccId))).toBe(409);
    expect(await statusOf(updateItem(manager, item.id, { risk: "x" }, item.updatedAt))).toBe(409);
    expect(await statusOf(deleteItem(manager, item.id))).toBe(409);
    expect(await statusOf(submitRegister(manager, ccId))).toBe(409);
    expect((await getRegister(manager, ccId)).writable).toBe(false);
  });
});
