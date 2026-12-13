-- AlterTable
ALTER TABLE "assessments" ALTER COLUMN "held_on" DROP NOT NULL,
ALTER COLUMN "total_marks" DROP NOT NULL,
ALTER COLUMN "file_id" DROP NOT NULL;

ALTER TABLE "assessments"
    ADD CONSTRAINT "assessments_paper_fields_check" CHECK (
        ("file_id" IS NULL AND "held_on" IS NULL AND "total_marks" IS NULL)
        OR ("file_id" IS NOT NULL AND "held_on" IS NOT NULL AND "total_marks" IS NOT NULL)
    );
