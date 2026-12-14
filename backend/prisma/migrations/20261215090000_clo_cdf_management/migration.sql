-- Module 3: CLO/CDF management (Phase 12). Adds three tables for drafts, versions and review comments of CAC tasks.
-- It changes no existing table, row or permission: access uses the existing CAC task permissions.

-- CreateEnum
CREATE TYPE "CdfDocumentKind" AS ENUM ('CDF', 'CLO_SET');

-- CreateEnum
CREATE TYPE "CdfOrigin" AS ENUM ('AI_CLOS', 'AI_REVISION', 'AI_NEW_COURSE', 'MANUAL');

-- CreateEnum
CREATE TYPE "CdfVersionStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'RETURNED', 'APPROVED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "CdfVersionSource" AS ENUM ('AI_GENERATED', 'AI_REFINED', 'MANUAL', 'NEW_REVISION');

-- CreateEnum
CREATE TYPE "CdfReviewAction" AS ENUM ('SUBMITTED', 'RETURNED', 'APPROVED', 'COMMENTED');

-- CreateTable
CREATE TABLE "cdf_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "department_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "course_id" UUID,
    "proposed_course_title" VARCHAR(200),
    "kind" "CdfDocumentKind" NOT NULL,
    "origin" "CdfOrigin" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "based_on_cdf_version" VARCHAR(10),
    "institutional_document_id" VARCHAR(64),
    "cac_task_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cdf_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cdf_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" UUID NOT NULL,
    "version_number" SMALLINT NOT NULL,
    "status" "CdfVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "source" "CdfVersionSource" NOT NULL,
    "content" JSONB NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "ai_result" JSONB,
    "validation_report" JSONB,
    "validated_content_hash" CHAR(64),
    "validated_at" TIMESTAMPTZ(3),
    "parent_version_id" UUID,
    "created_by_id" UUID NOT NULL,
    "submitted_by_id" UUID,
    "submitted_at" TIMESTAMPTZ(3),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cdf_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cdf_review_comments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "action" "CdfReviewAction" NOT NULL,
    "comment" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cdf_review_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cdf_documents_department_id_program_id_idx" ON "cdf_documents"("department_id", "program_id");

-- CreateIndex
CREATE INDEX "cdf_documents_course_id_idx" ON "cdf_documents"("course_id");

-- CreateIndex
CREATE INDEX "cdf_documents_cac_task_id_idx" ON "cdf_documents"("cac_task_id");

-- CreateIndex
CREATE INDEX "cdf_versions_status_idx" ON "cdf_versions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "cdf_versions_document_id_version_number_key" ON "cdf_versions"("document_id", "version_number");

-- CreateIndex
CREATE INDEX "cdf_review_comments_version_id_created_at_idx" ON "cdf_review_comments"("version_id", "created_at");

-- AddForeignKey
ALTER TABLE "cdf_documents" ADD CONSTRAINT "cdf_documents_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_documents" ADD CONSTRAINT "cdf_documents_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_documents" ADD CONSTRAINT "cdf_documents_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_documents" ADD CONSTRAINT "cdf_documents_cac_task_id_fkey" FOREIGN KEY ("cac_task_id") REFERENCES "cac_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_documents" ADD CONSTRAINT "cdf_documents_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_versions" ADD CONSTRAINT "cdf_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "cdf_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_versions" ADD CONSTRAINT "cdf_versions_parent_version_id_fkey" FOREIGN KEY ("parent_version_id") REFERENCES "cdf_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_versions" ADD CONSTRAINT "cdf_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_versions" ADD CONSTRAINT "cdf_versions_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_versions" ADD CONSTRAINT "cdf_versions_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_review_comments" ADD CONSTRAINT "cdf_review_comments_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "cdf_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cdf_review_comments" ADD CONSTRAINT "cdf_review_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Business rules Prisma cannot express
ALTER TABLE "cdf_documents"
    ADD CONSTRAINT "cdf_documents_course_check" CHECK ("course_id" IS NOT NULL OR "proposed_course_title" IS NOT NULL);

ALTER TABLE "cdf_versions"
    ADD CONSTRAINT "cdf_versions_number_check" CHECK ("version_number" >= 1),
    ADD CONSTRAINT "cdf_versions_review_check" CHECK ("status" NOT IN ('APPROVED', 'RETURNED') OR ("reviewed_by_id" IS NOT NULL AND "reviewed_at" IS NOT NULL));

-- A document has at most one open version (draft, submitted or returned) and at most one approved version.
-- Older approved versions are kept as SUPERSEDED, never deleted.
CREATE FUNCTION "cdf_versions_single_state"() RETURNS trigger AS $$
BEGIN
    IF NEW."status" IN ('DRAFT', 'SUBMITTED', 'RETURNED') AND EXISTS (
        SELECT 1 FROM "cdf_versions" WHERE "document_id" = NEW."document_id" AND "id" <> NEW."id" AND "status" IN ('DRAFT', 'SUBMITTED', 'RETURNED')
    ) THEN
        RAISE EXCEPTION 'CDF version rejected: the document already has an open version';
    END IF;
    IF NEW."status" = 'APPROVED' AND EXISTS (
        SELECT 1 FROM "cdf_versions" WHERE "document_id" = NEW."document_id" AND "id" <> NEW."id" AND "status" = 'APPROVED'
    ) THEN
        RAISE EXCEPTION 'CDF version rejected: the document already has an approved version';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD."status" IN ('APPROVED', 'SUPERSEDED') AND (NEW."content" IS DISTINCT FROM OLD."content") THEN
        RAISE EXCEPTION 'CDF version rejected: approved versions cannot be edited';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "cdf_versions_single_state_trigger"
    BEFORE INSERT OR UPDATE ON "cdf_versions"
    FOR EACH ROW EXECUTE FUNCTION "cdf_versions_single_state"();
