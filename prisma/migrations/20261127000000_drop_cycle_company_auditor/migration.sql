-- Cycles are no longer assigned to individual auditors: every group auditor sees every cycle.
ALTER TABLE "cycle_companies" DROP CONSTRAINT "cycle_companies_auditor_id_fkey";

DROP INDEX "cycle_companies_auditor_id_idx";

ALTER TABLE "cycle_companies" DROP COLUMN "auditor_id";
