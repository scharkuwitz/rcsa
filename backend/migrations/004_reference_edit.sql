-- Auditors edit the methodology page: every save becomes a new reference version.
-- A version also carries the methodology text, the risk-management process steps and the glossary;
-- probability scores gain a frequency and response types an English name.
ALTER TABLE "ref_versions" ADD COLUMN "methodology" JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "ref_versions" ADD COLUMN "terms" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "ref_scales" ADD COLUMN "frequency" TEXT;
ALTER TABLE "ref_response_types" ADD COLUMN "label_en" TEXT;

-- At most one current version.
CREATE UNIQUE INDEX "ref_versions_one_current_key" ON "ref_versions" ("is_current") WHERE "is_current";
