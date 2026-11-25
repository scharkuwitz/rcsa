-- CreateTable
CREATE TABLE "roles" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "companies" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "short_name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "company_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notifications_seen_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lookups" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "color" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "lookups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ref_versions" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ref_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ref_risk_types" (
    "id" TEXT NOT NULL,
    "ref_version_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "ref_risk_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ref_scales" (
    "id" TEXT NOT NULL,
    "ref_version_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "ref_scales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ref_matrix_cells" (
    "id" TEXT NOT NULL,
    "ref_version_id" TEXT NOT NULL,
    "likelihood" INTEGER NOT NULL,
    "impact" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "grade_code" TEXT NOT NULL,

    CONSTRAINT "ref_matrix_cells_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ref_grades" (
    "id" TEXT NOT NULL,
    "ref_version_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "color" TEXT NOT NULL,

    CONSTRAINT "ref_grades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ref_response_types" (
    "id" TEXT NOT NULL,
    "ref_version_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "ref_response_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_cycles" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "top_min" INTEGER NOT NULL DEFAULT 5,
    "note" TEXT,
    "ref_version_id" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cycle_columns" (
    "id" TEXT NOT NULL,
    "cycle_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL,
    "data_type" TEXT NOT NULL,
    "options" JSONB,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_locked" BOOLEAN NOT NULL DEFAULT false,
    "help" TEXT,

    CONSTRAINT "cycle_columns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cycle_companies" (
    "id" TEXT NOT NULL,
    "cycle_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "auditor_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "opened_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "return_note" TEXT,

    CONSTRAINT "cycle_companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_items" (
    "id" TEXT NOT NULL,
    "cycle_company_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "dept" TEXT NOT NULL DEFAULT '',
    "type_id" TEXT,
    "risk" TEXT NOT NULL DEFAULT '',
    "cause" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "current_control" TEXT NOT NULL DEFAULT '',
    "likelihood" INTEGER,
    "impact" INTEGER,
    "level" INTEGER,
    "rank" INTEGER,
    "grade" TEXT,
    "response_type_id" TEXT,
    "action" TEXT NOT NULL DEFAULT '',
    "owner" TEXT NOT NULL DEFAULT '',
    "due_date" DATE,
    "is_top" BOOLEAN NOT NULL DEFAULT false,
    "custom_values" JSONB NOT NULL DEFAULT '{}',
    "updated_by" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT,
    "comment" TEXT,
    "user_id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "companies_code_key" ON "companies"("code");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_id_idx" ON "users"("role_id");

-- CreateIndex
CREATE INDEX "users_company_id_idx" ON "users"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "lookups_kind_code_key" ON "lookups"("kind", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ref_versions_name_key" ON "ref_versions"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ref_risk_types_ref_version_id_code_key" ON "ref_risk_types"("ref_version_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ref_scales_ref_version_id_kind_score_key" ON "ref_scales"("ref_version_id", "kind", "score");

-- CreateIndex
CREATE UNIQUE INDEX "ref_matrix_cells_ref_version_id_likelihood_impact_key" ON "ref_matrix_cells"("ref_version_id", "likelihood", "impact");

-- CreateIndex
CREATE UNIQUE INDEX "ref_matrix_cells_ref_version_id_rank_key" ON "ref_matrix_cells"("ref_version_id", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "ref_grades_ref_version_id_code_key" ON "ref_grades"("ref_version_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ref_response_types_ref_version_id_code_key" ON "ref_response_types"("ref_version_id", "code");

-- CreateIndex
CREATE INDEX "risk_cycles_year_idx" ON "risk_cycles"("year");

-- CreateIndex
CREATE INDEX "risk_cycles_status_idx" ON "risk_cycles"("status");

-- CreateIndex
CREATE UNIQUE INDEX "cycle_columns_cycle_id_key_key" ON "cycle_columns"("cycle_id", "key");

-- CreateIndex
CREATE INDEX "cycle_companies_auditor_id_idx" ON "cycle_companies"("auditor_id");

-- CreateIndex
CREATE UNIQUE INDEX "cycle_companies_cycle_id_company_id_key" ON "cycle_companies"("cycle_id", "company_id");

-- CreateIndex
CREATE INDEX "risk_items_cycle_company_id_seq_idx" ON "risk_items"("cycle_company_id", "seq");

-- CreateIndex
CREATE INDEX "audit_logs_entity_entity_id_idx" ON "audit_logs"("entity", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_at_idx" ON "audit_logs"("at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ref_risk_types" ADD CONSTRAINT "ref_risk_types_ref_version_id_fkey" FOREIGN KEY ("ref_version_id") REFERENCES "ref_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ref_scales" ADD CONSTRAINT "ref_scales_ref_version_id_fkey" FOREIGN KEY ("ref_version_id") REFERENCES "ref_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ref_matrix_cells" ADD CONSTRAINT "ref_matrix_cells_ref_version_id_fkey" FOREIGN KEY ("ref_version_id") REFERENCES "ref_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ref_grades" ADD CONSTRAINT "ref_grades_ref_version_id_fkey" FOREIGN KEY ("ref_version_id") REFERENCES "ref_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ref_response_types" ADD CONSTRAINT "ref_response_types_ref_version_id_fkey" FOREIGN KEY ("ref_version_id") REFERENCES "ref_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_cycles" ADD CONSTRAINT "risk_cycles_ref_version_id_fkey" FOREIGN KEY ("ref_version_id") REFERENCES "ref_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_cycles" ADD CONSTRAINT "risk_cycles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_columns" ADD CONSTRAINT "cycle_columns_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "risk_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_companies" ADD CONSTRAINT "cycle_companies_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "risk_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_companies" ADD CONSTRAINT "cycle_companies_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cycle_companies" ADD CONSTRAINT "cycle_companies_auditor_id_fkey" FOREIGN KEY ("auditor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_items" ADD CONSTRAINT "risk_items_cycle_company_id_fkey" FOREIGN KEY ("cycle_company_id") REFERENCES "cycle_companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_items" ADD CONSTRAINT "risk_items_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "ref_risk_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_items" ADD CONSTRAINT "risk_items_response_type_id_fkey" FOREIGN KEY ("response_type_id") REFERENCES "ref_response_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_items" ADD CONSTRAINT "risk_items_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
