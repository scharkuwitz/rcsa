import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { ColumnInput } from "@/server/cycleRules";
import {
  closeCycle,
  createCycle,
  deleteCycle,
  getCycle,
  listCycles,
  publishCycle,
  replaceColumns,
  replaceCompanies,
  updateCycleInfo,
} from "@/server/cycles";
import { HttpError, type AuthUser } from "@/server/guards";
import { overlaps, unwatchOverlappingQueries, watchOverlappingQueries } from "./pg-overlap";

// Runs the cycle service against the dev DB (seeded). Every cycle it creates is removed afterwards.
const created: string[] = [];
let auditor: AuthUser;
let otherAuditorId: string;
let companyIds: Record<string, string>;
let tempAuditorId: string; // test-owned, so deactivating it touches no seeded account

const info = {
  year: 2099,
  title: "Тест цикл",
  startDate: "2099-01-01",
  dueDate: "2099-02-01",
  topMin: 3,
  note: null,
};

async function newCycle(title = info.title) {
  const { id } = await createCycle(auditor, { ...info, title });
  created.push(id);
  return id;
}

/** The service calls with the revision the wizard would have loaded just before saving. */
async function saveColumns(id: string, input: ColumnInput[]) {
  return replaceColumns(auditor, id, input, (await getCycle(id)).columnsRevision);
}
async function saveCompanies(id: string, input: { companyId: string; auditorId: string | null }[]) {
  return replaceCompanies(auditor, id, input, (await getCycle(id)).companiesRevision);
}

async function saveInfo(id: string, patch: Parameters<typeof updateCycleInfo>[2]) {
  return updateCycleInfo(auditor, id, patch, (await getCycle(id)).infoRevision);
}
async function publish(id: string) {
  return publishCycle(auditor, id, (await getCycle(id)).revision);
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

const asInput = (cols: Awaited<ReturnType<typeof getCycle>>["columns"]): ColumnInput[] =>
  cols.map((c) => ({
    key: c.key,
    label: c.label,
    dataType: c.dataType,
    isRequired: c.isRequired,
    isEnabled: c.isEnabled,
    options: c.options,
    help: c.help,
  }));

beforeAll(async () => {
  watchOverlappingQueries();
  const a = await db.user.findUniqueOrThrow({
    where: { email: "auditor1@max.test" },
    include: { role: true },
  });
  auditor = {
    id: a.id,
    email: a.email,
    fullName: a.fullName,
    role: "group_auditor",
    companyId: null,
  };
  otherAuditorId = (await db.user.findUniqueOrThrow({ where: { email: "auditor2@max.test" } })).id;
  const role = await db.role.findUniqueOrThrow({ where: { code: "group_auditor" } });
  tempAuditorId = (
    await db.user.create({
      data: {
        email: `temp-auditor-${Date.now()}@test.invalid`,
        passwordHash: "!", // never matches a bcrypt hash: cannot sign in
        fullName: "Түр аудитор",
        roleId: role.id,
      },
    })
  ).id;
  const companies = await db.company.findMany();
  companyIds = Object.fromEntries(companies.map((c) => [c.code, c.id]));
});

// No query may start on a connection that is still running another one (issue #4).
afterEach(() => {
  const seen = overlaps.splice(0);
  expect(seen, "queries sent in parallel on one connection").toEqual([]);
});

afterAll(async () => {
  unwatchOverlappingQueries();
  const ccs = await db.cycleCompany.findMany({ where: { cycleId: { in: created } } });
  await db.auditLog.deleteMany({
    where: { entityId: { in: [...created, ...ccs.map((c) => c.id)] } },
  });
  await db.riskCycle.deleteMany({ where: { id: { in: created } } });
  // Only a concrete id: an undefined filter would make Prisma delete every user.
  if (tempAuditorId) await db.user.delete({ where: { id: tempAuditorId } });
  await db.$disconnect();
});

describe("cycle service", () => {
  it("creates a draft with the default columns, the current ref version and all companies", async () => {
    const id = await newCycle();
    const c = await getCycle(id);
    const ref = await db.refVersion.findFirstOrThrow({ where: { isCurrent: true } });
    expect(c.status).toBe("draft");
    expect(c.refVersion.id).toBe(ref.id);
    expect(c.columns.map((col) => col.key)).toEqual([
      "dept",
      "type_id",
      "risk",
      "cause",
      "description",
      "current_control",
      "likelihood",
      "impact",
      "level",
      "grade",
      "response_type_id",
      "action",
      "owner",
      "due_date",
      "is_top",
    ]);
    expect(c.columns.every((col) => col.isSystem)).toBe(true);
    expect(c.companies).toHaveLength(17);
    expect(c.companies.every((cc) => cc.status === "draft")).toBe(true);
    // every suggested auditor is an active auditor (which one depends on earlier cycles: see the
    // carry-forward test below and the suggestAuditors unit tests)
    const auditorIds = new Set(
      (await db.user.findMany({ where: { isActive: true, role: { code: "group_auditor" } } })).map(
        (u) => u.id,
      ),
    );
    expect(c.companies.every((cc) => cc.auditorId && auditorIds.has(cc.auditorId))).toBe(true);
    const log = await db.auditLog.findFirst({ where: { entityId: id, action: "create" } });
    expect(log?.toStatus).toBe("draft");
    expect((await listCycles()).find((l) => l.id === id)?.companiesByStatus).toEqual({ draft: 17 });
  });

  it("a new cycle suggests the auditor each company had in the latest cycle", async () => {
    const first = await newCycle();
    const assignments = (await getCycle(first)).companies.map((cc) => ({
      companyId: cc.companyId,
      auditorId: cc.companyId === companyIds.khan_altai ? otherAuditorId : cc.auditorId,
    }));
    await saveCompanies(first, assignments);
    const second = await getCycle(await newCycle());
    expect(second.companies.find((cc) => cc.companyId === companyIds.khan_altai)!.auditorId).toBe(
      otherAuditorId,
    );
  });

  it("edits a draft fully and runs the whole publish → freeze → close path", async () => {
    const id = await newCycle();
    await saveInfo(id, { title: "Шинэ нэр", topMin: 4 });
    expect(await statusOf(saveInfo(id, { dueDate: "2098-12-31" }))).toBe(400);

    // columns: add a select custom column, disable one optional column, move is_top first
    const cols = asInput((await getCycle(id)).columns).map((c) =>
      c.key === "description" ? { ...c, isEnabled: false } : c,
    );
    const isTop = cols.pop()!;
    await saveColumns(id, [
      isTop,
      ...cols,
      {
        key: "custom_1",
        label: "Хэлтсийн ангилал",
        dataType: "select",
        isRequired: true,
        isEnabled: true,
        options: [
          { code: "o1", label: "Үндсэн" },
          { code: "o2", label: "Туслах" },
        ],
      },
    ]);
    let c = await getCycle(id);
    expect(c.columns[0].key).toBe("is_top");
    expect(c.columns.map((col) => col.order)).toEqual(c.columns.map((_, i) => i + 1));
    expect(c.columns.find((col) => col.key === "description")!.isEnabled).toBe(false);
    expect(c.columns.at(-1)).toMatchObject({ key: "custom_1", section: "custom", isSystem: false });
    expect(c.columns.at(-1)!.options).toHaveLength(2);

    // an invalid list is refused as a whole with every reason
    const bad = asInput(c.columns).map((col) =>
      col.key === "risk" ? { ...col, isEnabled: false } : col,
    );
    try {
      await saveColumns(id, bad);
      throw new Error("expected a 400");
    } catch (e) {
      expect((e as HttpError).status).toBe(400);
      expect((e as HttpError).details!.join()).toContain("Эрсдэл");
    }
    expect((await getCycle(id)).columns.find((col) => col.key === "risk")!.isEnabled).toBe(true);

    // companies: two of them, one with another auditor
    await saveCompanies(id, [
      { companyId: companyIds.max_impex, auditorId: otherAuditorId },
      { companyId: companyIds.suu, auditorId: null },
    ]);
    c = await getCycle(id);
    expect(c.companies.map((cc) => cc.companyId).sort()).toEqual(
      [companyIds.max_impex, companyIds.suu].sort(),
    );

    await publish(id);
    c = await getCycle(id);
    expect(c.status).toBe("open");
    expect(c.sentAt).not.toBeNull();
    expect(c.companies.every((cc) => cc.status === "open" && cc.openedAt)).toBe(true);
    const logs = await db.auditLog.findMany({
      where: {
        entityId: { in: [id, ...c.companies.map((cc) => cc.id)] },
        action: { in: ["publish", "status_change"] },
      },
    });
    expect(logs.map((l) => `${l.entity}:${l.action}:${l.fromStatus}>${l.toStatus}`).sort()).toEqual(
      [
        "cycle_company:status_change:draft>open",
        "cycle_company:status_change:draft>open",
        "risk_cycle:publish:draft>open",
      ],
    );

    // frozen after publish
    expect(await statusOf(saveColumns(id, asInput(c.columns)))).toBe(409);
    expect(
      await statusOf(saveCompanies(id, [{ companyId: companyIds.max_impex, auditorId: null }])),
    ).toBe(409);
    expect(await statusOf(saveInfo(id, { title: "x" }))).toBe(409);
    expect(await statusOf(saveInfo(id, { startDate: "2099-01-02" }))).toBe(409);
    expect(await statusOf(deleteCycle(auditor, id))).toBe(409);
    expect(await statusOf(publish(id))).toBe(409);
    // ...but due date, note and auditors stay editable
    await saveInfo(id, { dueDate: "2099-03-01", note: "Сунгасан" });
    await saveCompanies(id, [
      { companyId: companyIds.suu, auditorId: auditor.id },
      { companyId: companyIds.max_impex, auditorId: auditor.id },
    ]);
    c = await getCycle(id);
    expect(c.dueDate).toBe("2099-03-01");
    expect(c.note).toBe("Сунгасан");
    expect(c.companies.every((cc) => cc.auditorId === auditor.id && cc.status === "open")).toBe(
      true,
    );

    await closeCycle(auditor, id);
    c = await getCycle(id);
    expect(c.status).toBe("closed");
    expect(c.closedAt).not.toBeNull();
    expect(await statusOf(closeCycle(auditor, id))).toBe(409);
    expect(await statusOf(saveInfo(id, { note: "x" }))).toBe(409);
    expect(
      await statusOf(
        saveCompanies(
          id,
          c.companies.map((cc) => ({ companyId: cc.companyId, auditorId: null })),
        ),
      ),
    ).toBe(409);
    expect(await db.auditLog.count({ where: { entityId: id, action: "close" } })).toBe(1);
  });

  it("refuses to publish without companies and lists the reason", async () => {
    const id = await newCycle();
    await saveCompanies(id, []);
    try {
      await publish(id);
      throw new Error("expected a 400");
    } catch (e) {
      expect((e as HttpError).status).toBe(400);
      expect((e as HttpError).details).toEqual(["Дор хаяж нэг компани сонгоно уу"]);
    }
    expect((await getCycle(id)).status).toBe("draft");
  });

  it("rejects unknown companies and auditors, and risk managers as auditors", async () => {
    const id = await newCycle();
    const rm = await db.user.findUniqueOrThrow({ where: { email: "rm.max_impex@max.test" } });
    expect(await statusOf(saveCompanies(id, [{ companyId: "nope", auditorId: null }]))).toBe(400);
    expect(
      await statusOf(saveCompanies(id, [{ companyId: companyIds.suu, auditorId: rm.id }])),
    ).toBe(400);
  });

  it("keeps an assignment whose auditor was deactivated, but refuses a new one", async () => {
    const id = await newCycle();
    await saveCompanies(id, [
      { companyId: companyIds.suu, auditorId: tempAuditorId },
      { companyId: companyIds.max_impex, auditorId: null },
    ]);
    await db.user.update({ where: { id: tempAuditorId }, data: { isActive: false } });
    const suu = (await getCycle(id)).companies.find((cc) => cc.companyId === companyIds.suu)!;
    expect(suu).toMatchObject({ auditorName: "Түр аудитор", auditorActive: false }); // marked in the wizard
    try {
      // re-saving the tab unchanged still works
      await saveCompanies(id, [
        { companyId: companyIds.suu, auditorId: tempAuditorId },
        { companyId: companyIds.max_impex, auditorId: auditor.id },
      ]);
      // assigning the inactive auditor to another company does not
      expect(
        await statusOf(
          saveCompanies(id, [
            { companyId: companyIds.suu, auditorId: tempAuditorId },
            { companyId: companyIds.max_impex, auditorId: tempAuditorId },
          ]),
        ),
      ).toBe(400);
    } finally {
      await db.user.update({ where: { id: tempAuditorId }, data: { isActive: true } });
    }
  });

  it("refuses a tab save made from data that changed meanwhile (409)", async () => {
    const id = await newCycle();
    const before = await getCycle(id);
    // another auditor saves the companies tab first
    await saveCompanies(
      id,
      before.companies.map((cc) => ({ companyId: cc.companyId, auditorId: null })),
    );
    expect(
      await statusOf(
        replaceCompanies(
          auditor,
          id,
          before.companies.map((cc) => ({ companyId: cc.companyId, auditorId: cc.auditorId })),
          before.companiesRevision,
        ),
      ),
    ).toBe(409);
    // the same for basic info and for publishing what was shown
    await saveInfo(id, { title: "Өөр аудитор" });
    expect(await statusOf(updateCycleInfo(auditor, id, { title: "Би" }, before.infoRevision))).toBe(
      409,
    );
    expect(await statusOf(publishCycle(auditor, id, before.revision))).toBe(409);
    expect((await getCycle(id)).status).toBe("draft");
    // the same for columns
    await saveColumns(
      id,
      asInput(before.columns).map((c) =>
        c.key === "description" ? { ...c, isEnabled: false } : c,
      ),
    );
    expect(
      await statusOf(replaceColumns(auditor, id, asInput(before.columns), before.columnsRevision)),
    ).toBe(409);
  });

  it("deletes a draft with its columns and company rows", async () => {
    const id = await newCycle();
    await deleteCycle(auditor, id);
    expect(await db.riskCycle.findUnique({ where: { id } })).toBeNull();
    expect(await db.cycleColumn.count({ where: { cycleId: id } })).toBe(0);
    expect(await db.cycleCompany.count({ where: { cycleId: id } })).toBe(0);
    expect(await statusOf(getCycle(id))).toBe(404);
  });

  it("a company edit racing a publish: exactly one wins, never a half-open cycle", async () => {
    const id = await newCycle();
    const before = await getCycle(id);
    // Both start from the same loaded state, as two auditors' browsers would.
    const [pub, edit] = await Promise.allSettled([
      publishCycle(auditor, id, before.revision),
      replaceCompanies(
        auditor,
        id,
        [{ companyId: companyIds.suu, auditorId: null }],
        before.companiesRevision,
      ),
    ]);
    const c = await getCycle(id);
    expect([pub.status, edit.status].sort()).toEqual(["fulfilled", "rejected"]);
    const loser = (pub.status === "rejected" ? pub : edit) as PromiseRejectedResult;
    expect((loser.reason as HttpError).status).toBe(409);
    if (pub.status === "fulfilled") {
      expect(c.status).toBe("open");
      expect(c.companies).toHaveLength(17);
      expect(c.companies.every((cc) => cc.status === "open")).toBe(true);
    } else {
      // the edit won, so the publish that was confirmed for the old selection was refused
      expect(c.status).toBe("draft");
      expect(c.companies).toHaveLength(1);
      expect(c.companies[0].status).toBe("draft");
    }
  });
});
