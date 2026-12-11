-- PACROTEK ONE – OHS document library.
-- CreateEnum
CREATE TYPE "OhsDocType" AS ENUM ('POLICY', 'PROCEDURE', 'RISK_ASSESSMENT', 'METHOD_STATEMENT', 'PERMIT_TO_WORK', 'INSPECTION', 'INCIDENT_REPORT', 'TOOLBOX_TALK', 'TRAINING_RECORD', 'CERTIFICATE', 'SAFETY_DATA_SHEET', 'EMERGENCY_PLAN', 'LEGAL_REGISTER', 'OTHER');

-- CreateEnum
CREATE TYPE "OhsDocStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "ohs_documents" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" "OhsDocType" NOT NULL,
    "description" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "OhsDocStatus" NOT NULL DEFAULT 'ACTIVE',
    "confidential" BOOLEAN NOT NULL DEFAULT false,
    "site_id" TEXT,
    "project_id" TEXT,
    "work_order_id" TEXT,
    "employee_id" TEXT,
    "owner_id" TEXT,
    "effective_date" DATE,
    "review_date" DATE,
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "content_text" TEXT,
    "search_vector" tsvector,
    "created_by_id" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "archived_at" TIMESTAMPTZ,

    CONSTRAINT "ohs_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ohs_document_versions" (
    "id" TEXT NOT NULL,
    "ohs_document_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "document_id" TEXT NOT NULL,
    "notes" TEXT,
    "text_extracted" BOOLEAN NOT NULL DEFAULT false,
    "uploaded_by_id" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ohs_document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ohs_documents_number_key" ON "ohs_documents"("number");

-- CreateIndex
CREATE INDEX "ohs_documents_type_status_idx" ON "ohs_documents"("type", "status");

-- CreateIndex
CREATE INDEX "ohs_documents_review_date_idx" ON "ohs_documents"("review_date");

-- CreateIndex
CREATE INDEX "ohs_documents_site_id_idx" ON "ohs_documents"("site_id");

-- CreateIndex
CREATE INDEX "ohs_documents_search_vector_idx" ON "ohs_documents" USING GIN ("search_vector");

-- CreateIndex
CREATE UNIQUE INDEX "ohs_document_versions_document_id_key" ON "ohs_document_versions"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "ohs_document_versions_ohs_document_id_version_key" ON "ohs_document_versions"("ohs_document_id", "version");

-- AddForeignKey
ALTER TABLE "ohs_documents" ADD CONSTRAINT "ohs_documents_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ohs_documents" ADD CONSTRAINT "ohs_documents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ohs_documents" ADD CONSTRAINT "ohs_documents_work_order_id_fkey" FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ohs_documents" ADD CONSTRAINT "ohs_documents_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ohs_documents" ADD CONSTRAINT "ohs_documents_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ohs_document_versions" ADD CONSTRAINT "ohs_document_versions_ohs_document_id_fkey" FOREIGN KEY ("ohs_document_id") REFERENCES "ohs_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ohs_document_versions" ADD CONSTRAINT "ohs_document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Full-text search: weighted vector kept in step by a trigger
-- (A: number + title, B: description + tags, C: text extracted from the file).
CREATE OR REPLACE FUNCTION ohs_documents_search_vector() RETURNS trigger AS $$
DECLARE
  a text := coalesce(NEW.number, '') || ' ' || coalesce(NEW.title, '');
  b text := coalesce(NEW.description, '') || ' ' || coalesce(array_to_string(NEW.tags, ' '), '');
  c text := left(coalesce(NEW.content_text, ''), 900000);
BEGIN
  -- 'english' gives stemmed matches (inspected → inspect); 'simple' keeps whole words
  -- so partly typed words match by prefix (harn → harness, which English stems to "har").
  NEW.search_vector :=
    setweight(to_tsvector('english', a), 'A') || setweight(to_tsvector('simple', a), 'A') ||
    setweight(to_tsvector('english', b), 'B') || setweight(to_tsvector('simple', b), 'B') ||
    setweight(to_tsvector('english', c), 'C') || setweight(to_tsvector('simple', c), 'C');
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ohs_documents_search_vector
  BEFORE INSERT OR UPDATE OF number, title, description, tags, content_text ON "ohs_documents"
  FOR EACH ROW EXECUTE FUNCTION ohs_documents_search_vector();

-- Version history is append-only.
CREATE OR REPLACE FUNCTION ohs_versions_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'OHS_VERSION_IMMUTABLE: document versions cannot be changed or deleted';
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ohs_versions_append_only
  BEFORE UPDATE OR DELETE ON "ohs_document_versions"
  FOR EACH ROW EXECUTE FUNCTION ohs_versions_append_only();

-- New permissions, granted to the default roles so existing databases need only `migrate deploy`.
INSERT INTO "permissions" ("id", "key", "description") VALUES
  (gen_random_uuid()::text, 'ohs.read', 'View the OHS document library'),
  (gen_random_uuid()::text, 'ohs.write', 'Upload, revise and archive OHS documents'),
  (gen_random_uuid()::text, 'ohs.confidential', 'View confidential OHS documents (incidents, medical, personal)')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id" FROM "roles" r JOIN "permissions" p ON
  (p."key" = 'ohs.read' AND r."key" IN ('MANAGING_DIRECTOR','SYSTEM_ADMIN','OPERATIONS_MANAGER','PROJECT_MANAGER','FINANCE_OFFICER','HR_OFFICER','OHS_OFFICER','QA_INSPECTOR','TEAM_LEADER','FIELD_TECHNICIAN','DRIVE_TESTER','CONTRACTOR'))
  OR (p."key" = 'ohs.write' AND r."key" IN ('MANAGING_DIRECTOR','OHS_OFFICER','OPERATIONS_MANAGER','PROJECT_MANAGER'))
  OR (p."key" = 'ohs.confidential' AND r."key" IN ('MANAGING_DIRECTOR','OHS_OFFICER','HR_OFFICER'))
ON CONFLICT DO NOTHING;
