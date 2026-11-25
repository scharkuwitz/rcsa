import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db";
import { seed } from "../../prisma/seed-lib";
import { matrixCells } from "../../prisma/seed-data/ref-v1";
import { computeScore } from "@/server/scoring";

const prisma = createPrismaClient();

async function counts() {
  const [
    roles,
    lookups,
    refVersions,
    companies,
    users,
    auditors,
    managers,
    types,
    scales,
    cells,
    grades,
    responses,
  ] = await Promise.all([
    prisma.role.count(),
    prisma.lookup.count(),
    prisma.refVersion.count(),
    prisma.company.count(),
    prisma.user.count(),
    prisma.user.count({ where: { role: { code: "group_auditor" } } }),
    prisma.user.count({ where: { role: { code: "risk_manager" } } }),
    prisma.refRiskType.count(),
    prisma.refScale.count(),
    prisma.refMatrixCell.count(),
    prisma.refGrade.count(),
    prisma.refResponseType.count(),
  ]);
  return {
    roles,
    lookups,
    refVersions,
    companies,
    users,
    auditors,
    managers,
    types,
    scales,
    cells,
    grades,
    responses,
  };
}

describe("seed (needs the dev database, run `npm run db:reset` first)", () => {
  let before: Awaited<ReturnType<typeof counts>>;

  beforeAll(async () => {
    await seed(prisma);
    before = await counts();
  });
  afterAll(() => prisma.$disconnect());

  it("seeds the expected row counts", () => {
    expect(before).toEqual({
      roles: 2,
      lookups: 11, // 3 cycle + 4 cycle company + 4 section
      refVersions: 1,
      companies: 17,
      users: 22,
      auditors: 5,
      managers: 17,
      types: 14,
      scales: 10,
      cells: 25,
      grades: 4,
      responses: 4,
    });
  });

  it("is idempotent: running the seed again changes no counts", async () => {
    await seed(prisma);
    expect(await counts()).toEqual(before);
  });

  it("keeps the password hash stable on re-seed", async () => {
    const a = await prisma.user.findUniqueOrThrow({ where: { email: "auditor1@max.test" } });
    await seed(prisma);
    const b = await prisma.user.findUniqueOrThrow({ where: { email: "auditor1@max.test" } });
    expect(b.passwordHash).toBe(a.passwordHash);
    expect(a.passwordHash).not.toContain(process.env.SEED_PASSWORD!);
  });

  it("refuses the placeholder and over-long seed passwords", async () => {
    await expect(seed(prisma, "change-me")).rejects.toThrow(/placeholder/);
    await expect(seed(prisma, "x".repeat(73))).rejects.toThrow(/72 bytes/);
  });

  it("marks v1 as the current reference version", async () => {
    const v = await prisma.refVersion.findUniqueOrThrow({ where: { name: "v1" } });
    expect(v.isCurrent).toBe(true);
  });

  it("stores the verbatim status descriptions", async () => {
    const rows = await prisma.lookup.findMany({ where: { kind: "cycle_company_status" } });
    const d = Object.fromEntries(rows.map((r) => [r.code, r.description]));
    expect(d.open).toBe("Компанид шинээр ирсэн, хараахан бөглөж эхлээгүй");
    expect(d.in_progress).toBe("Бөглөж байна. Ноорог автоматаар хадгалагдана");
    expect(d.sent).toBe("Засах боломжгүй, Дотоод Аудитын Хороонд хянуулахаар илгээсэн.");
  });

  it("gives every risk manager a company and no auditor one", async () => {
    const users = await prisma.user.findMany({ include: { role: true } });
    for (const u of users) {
      if (u.role.code === "risk_manager") expect(u.companyId, u.email).not.toBeNull();
      else expect(u.companyId, u.email).toBeNull();
    }
  });

  it("assigns every company to exactly one default auditor", async () => {
    const { defaultAuditorEmailByCompany } = await import("../../prisma/seed-data/people");
    const codes = (await prisma.company.findMany()).map((c) => c.code).sort();
    expect(Object.keys(defaultAuditorEmailByCompany).sort()).toEqual(codes);
  });

  it("stores no trailing whitespace in reference text", async () => {
    const types = await prisma.refRiskType.findMany();
    for (const t of types) {
      expect(t.label).toBe(t.label.trim());
      expect(t.description).toBe(t.description.trim());
    }
  });

  it("scores from the DB matrix the same as from the seed data", async () => {
    const dbCells = await prisma.refMatrixCell.findMany();
    for (let l = 1; l <= 5; l++) {
      for (let i = 1; i <= 5; i++) {
        expect(computeScore({ matrixCells: dbCells }, l, i)).toEqual(
          computeScore({ matrixCells }, l, i),
        );
      }
    }
  });
});
