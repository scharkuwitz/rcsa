import bcrypt from "bcryptjs";
import type { PrismaClient } from "../src/generated/prisma/client";
import { lookups } from "./seed-data/lookups";
import {
  auditorCompanies,
  auditorEmail,
  companies,
  riskManagerEmail,
  roles,
} from "./seed-data/people";
import {
  REF_VERSION_NAME,
  grades,
  impactScale,
  matrixCells,
  probabilityScale,
  responseTypes,
  riskTypes,
} from "./seed-data/ref-v1";

/** Idempotent: every row is upserted by its natural key, so re-running changes nothing. */
export async function seed(prisma: PrismaClient, seedPassword = process.env.SEED_PASSWORD) {
  if (!seedPassword) throw new Error("SEED_PASSWORD is not set");
  if (seedPassword.startsWith("change-me")) {
    throw new Error("SEED_PASSWORD is still the .env.example placeholder: choose a real password");
  }
  if (Buffer.byteLength(seedPassword) > 72) {
    throw new Error("SEED_PASSWORD must be at most 72 bytes (bcrypt ignores anything longer)");
  }

  // Roles
  for (const r of roles) {
    await prisma.role.upsert({ where: { code: r.code }, update: { label: r.label }, create: r });
  }

  // Lookups
  for (const l of lookups) {
    const { kind, code, ...data } = l;
    await prisma.lookup.upsert({
      where: { kind_code: { kind, code } },
      update: data,
      create: l,
    });
  }

  // Reference data v1
  const ref = await prisma.refVersion.upsert({
    where: { name: REF_VERSION_NAME },
    update: { isCurrent: true },
    create: { name: REF_VERSION_NAME, isCurrent: true },
  });
  const refVersionId = ref.id;
  for (const t of riskTypes) {
    const { code, ...data } = t;
    await prisma.refRiskType.upsert({
      where: { refVersionId_code: { refVersionId, code } },
      update: data,
      create: { refVersionId, ...t },
    });
  }
  for (const [kind, scale] of [
    ["probability", probabilityScale],
    ["impact", impactScale],
  ] as const) {
    for (const s of scale) {
      const { score, ...data } = s;
      await prisma.refScale.upsert({
        where: { refVersionId_kind_score: { refVersionId, kind, score } },
        update: data,
        create: { refVersionId, kind, ...s },
      });
    }
  }
  for (const c of matrixCells) {
    const { likelihood, impact, ...data } = c;
    await prisma.refMatrixCell.upsert({
      where: { refVersionId_likelihood_impact: { refVersionId, likelihood, impact } },
      update: data,
      create: { refVersionId, ...c },
    });
  }
  for (const g of grades) {
    const { code, ...data } = g;
    await prisma.refGrade.upsert({
      where: { refVersionId_code: { refVersionId, code } },
      update: data,
      create: { refVersionId, ...g },
    });
  }
  for (const r of responseTypes) {
    const { code, ...data } = r;
    await prisma.refResponseType.upsert({
      where: { refVersionId_code: { refVersionId, code } },
      update: data,
      create: { refVersionId, ...r },
    });
  }

  // Companies
  for (const [i, c] of companies.entries()) {
    const { code, ...data } = c;
    await prisma.company.upsert({
      where: { code },
      update: { ...data, order: i + 1 },
      create: { ...c, order: i + 1 },
    });
  }

  // Users. The password hash is only set on create, so re-running does not churn salts.
  const passwordHash = await bcrypt.hash(seedPassword, 10);
  const auditorRole = await prisma.role.findUniqueOrThrow({ where: { code: "group_auditor" } });
  const managerRole = await prisma.role.findUniqueOrThrow({ where: { code: "risk_manager" } });

  for (const n of Object.keys(auditorCompanies).map(Number)) {
    const email = auditorEmail(n);
    const fullName = `Аудитор ${n}`;
    await prisma.user.upsert({
      where: { email },
      update: { fullName, roleId: auditorRole.id },
      create: { email, fullName, passwordHash, roleId: auditorRole.id },
    });
  }
  for (const c of companies) {
    const company = await prisma.company.findUniqueOrThrow({ where: { code: c.code } });
    const email = riskManagerEmail(c.code);
    const fullName = `Эрсдэлийн менежер, ${c.shortName}`;
    await prisma.user.upsert({
      where: { email },
      update: { fullName, roleId: managerRole.id, companyId: company.id },
      create: { email, fullName, passwordHash, roleId: managerRole.id, companyId: company.id },
    });
  }
}
