-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('UNIVERSITY_ADMIN', 'DEAN', 'CHAIRMAN', 'HOD', 'CAC_HEAD', 'CAC_MEMBER', 'COORDINATOR', 'FOCAL_PERSON', 'FACULTY_MEMBER');

-- CreateEnum
CREATE TYPE "RoleScope" AS ENUM ('UNIVERSITY', 'FACULTY', 'DEPARTMENT', 'PROGRAM');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "CacPosition" AS ENUM ('MEMBER', 'SECRETARY');

-- CreateEnum
CREATE TYPE "PasswordResetStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SemesterTerm" AS ENUM ('SPRING', 'SUMMER', 'FALL');

-- CreateEnum
CREATE TYPE "CacTaskType" AS ENUM ('WRITE_CLOS', 'MAP_CLOS_TO_PLOS', 'PREPARE_CDF', 'REVIEW_CLO_WORDING');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "CacTaskStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'DONE');

-- CreateEnum
CREATE TYPE "FolderStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'IN_REVIEW', 'RETURNED', 'ACCEPTED');

-- CreateEnum
CREATE TYPE "FolderDocumentType" AS ENUM ('CDF', 'CLO_DOCUMENT', 'COURSE_OUTLINE');

-- CreateEnum
CREATE TYPE "AssessmentType" AS ENUM ('QUIZ', 'ASSIGNMENT', 'MIDTERM', 'FINAL');

-- CreateEnum
CREATE TYPE "SamplePerformance" AS ENUM ('BEST', 'AVERAGE', 'WORST');

-- CreateEnum
CREATE TYPE "FolderReminderType" AS ENUM ('EVIDENCE_REQUEST', 'AUTOMATIC_REMINDER');

-- CreateTable
CREATE TABLE "academic_faculties" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(150) NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "academic_faculties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "faculty_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "programs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "department_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" VARCHAR(30) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "designation" VARCHAR(100) NOT NULL,
    "specialization" VARCHAR(150),
    "joining_date" DATE,
    "password_hash" VARCHAR(100),
    "password_changed_at" TIMESTAMPTZ(3),
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "temporary_password_expires_at" TIMESTAMPTZ(3),
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "deleted_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "code" "RoleCode" NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "scope" "RoleScope" NOT NULL,
    "rank" SMALLINT NOT NULL,
    "description" VARCHAR(255) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "permissions" (
    "code" VARCHAR(80) NOT NULL,
    "module" VARCHAR(60) NOT NULL,
    "description" VARCHAR(255) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_code" "RoleCode" NOT NULL,
    "permission_code" VARCHAR(80) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_code","permission_code")
);

-- CreateTable
CREATE TABLE "role_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "role_code" "RoleCode" NOT NULL,
    "faculty_id" UUID,
    "department_id" UUID,
    "program_id" UUID,
    "cac_position" "CacPosition",
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "start_date" DATE NOT NULL DEFAULT CURRENT_DATE,
    "end_date" DATE,
    "assigned_by_id" UUID,
    "ended_at" TIMESTAMPTZ(3),
    "ended_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "status" "PasswordResetStatus" NOT NULL DEFAULT 'PENDING',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),
    "resolved_by_id" UUID,

    CONSTRAINT "password_reset_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" UUID,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(60) NOT NULL,
    "entity_id" UUID,
    "old_values" JSONB,
    "new_values" JSONB,
    "ip_address" VARCHAR(45),
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "semesters" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "term" "SemesterTerm" NOT NULL,
    "year" SMALLINT NOT NULL,
    "name" VARCHAR(30) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "is_current" BOOLEAN,
    "cdf_deadline" DATE,
    "folder_deadline" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "semesters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "department_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "theory_credit_hours" SMALLINT NOT NULL,
    "lab_credit_hours" SMALLINT NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_prerequisites" (
    "course_id" UUID NOT NULL,
    "prerequisite_course_id" UUID NOT NULL,

    CONSTRAINT "course_prerequisites_pkey" PRIMARY KEY ("course_id","prerequisite_course_id")
);

-- CreateTable
CREATE TABLE "program_courses" (
    "program_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "semester_number" SMALLINT,

    CONSTRAINT "program_courses_pkey" PRIMARY KEY ("program_id","course_id")
);

-- CreateTable
CREATE TABLE "course_sections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "semester_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "section_code" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "course_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_allocations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "section_id" UUID NOT NULL,
    "faculty_member_id" UUID NOT NULL,
    "allocated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "course_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "focal_person_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "focal_person_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "semester_id" UUID NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "focal_person_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_folders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "section_id" UUID NOT NULL,
    "status" "FolderStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "deadline" DATE,
    "submitted_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "course_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stored_files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "original_name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "checksum_sha256" CHAR(64) NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folder_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "folder_id" UUID NOT NULL,
    "document_type" "FolderDocumentType" NOT NULL,
    "file_id" UUID NOT NULL,
    "version_label" VARCHAR(30),
    "attached_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "folder_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "folder_id" UUID NOT NULL,
    "assessment_type" "AssessmentType" NOT NULL,
    "sequence_number" SMALLINT NOT NULL,
    "held_on" DATE NOT NULL,
    "total_marks" DECIMAL(6,2) NOT NULL,
    "file_id" UUID NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_samples" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "performance_level" "SamplePerformance" NOT NULL,
    "file_id" UUID NOT NULL,
    "obtained_marks" DECIMAL(6,2) NOT NULL,
    "identity_hidden_confirmed" BOOLEAN NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "student_samples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folder_reminders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "folder_id" UUID NOT NULL,
    "reminder_type" "FolderReminderType" NOT NULL,
    "sent_by_id" UUID,
    "message" VARCHAR(1000),
    "missing_items" JSONB NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "folder_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cac_tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "department_id" UUID NOT NULL,
    "semester_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "task_type" "CacTaskType" NOT NULL,
    "assigned_to_id" UUID NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "deadline" DATE NOT NULL,
    "note" VARCHAR(500),
    "status" "CacTaskStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "progress" SMALLINT NOT NULL DEFAULT 0,
    "member_note" VARCHAR(300),
    "completed_at" TIMESTAMPTZ(3),
    "last_reminder_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cac_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cac_task_updates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "task_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "status" "CacTaskStatus" NOT NULL,
    "progress" SMALLINT NOT NULL,
    "note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cac_task_updates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "academic_faculties_name_key" ON "academic_faculties"("name");

-- CreateIndex
CREATE UNIQUE INDEX "academic_faculties_code_key" ON "academic_faculties"("code");

-- CreateIndex
CREATE UNIQUE INDEX "departments_code_key" ON "departments"("code");

-- CreateIndex
CREATE UNIQUE INDEX "departments_faculty_id_name_key" ON "departments"("faculty_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "programs_code_key" ON "programs"("code");

-- CreateIndex
CREATE UNIQUE INDEX "programs_name_key" ON "programs"("name");

-- CreateIndex
CREATE INDEX "programs_department_id_idx" ON "programs"("department_id");

-- CreateIndex
CREATE UNIQUE INDEX "programs_id_department_id_key" ON "programs"("id", "department_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_employee_id_key" ON "users"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_status_idx" ON "users"("status");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "roles_rank_key" ON "roles"("rank");

-- CreateIndex
CREATE INDEX "role_permissions_permission_code_idx" ON "role_permissions"("permission_code");

-- CreateIndex
CREATE INDEX "role_assignments_user_id_status_idx" ON "role_assignments"("user_id", "status");

-- CreateIndex
CREATE INDEX "role_assignments_role_code_status_idx" ON "role_assignments"("role_code", "status");

-- CreateIndex
CREATE INDEX "role_assignments_faculty_id_role_code_idx" ON "role_assignments"("faculty_id", "role_code");

-- CreateIndex
CREATE INDEX "role_assignments_department_id_role_code_idx" ON "role_assignments"("department_id", "role_code");

-- CreateIndex
CREATE INDEX "role_assignments_program_id_idx" ON "role_assignments"("program_id");

-- CreateIndex
CREATE INDEX "password_reset_requests_user_id_idx" ON "password_reset_requests"("user_id");

-- CreateIndex
CREATE INDEX "password_reset_requests_status_requested_at_idx" ON "password_reset_requests"("status", "requested_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "semesters_name_key" ON "semesters"("name");

-- CreateIndex
CREATE UNIQUE INDEX "semesters_is_current_key" ON "semesters"("is_current");

-- CreateIndex
CREATE UNIQUE INDEX "semesters_term_year_key" ON "semesters"("term", "year");

-- CreateIndex
CREATE UNIQUE INDEX "courses_code_key" ON "courses"("code");

-- CreateIndex
CREATE INDEX "courses_department_id_idx" ON "courses"("department_id");

-- CreateIndex
CREATE INDEX "course_prerequisites_prerequisite_course_id_idx" ON "course_prerequisites"("prerequisite_course_id");

-- CreateIndex
CREATE INDEX "program_courses_course_id_idx" ON "program_courses"("course_id");

-- CreateIndex
CREATE INDEX "course_sections_program_id_course_id_idx" ON "course_sections"("program_id", "course_id");

-- CreateIndex
CREATE UNIQUE INDEX "course_sections_offering_key" ON "course_sections"("semester_id", "course_id", "program_id", "section_code");

-- CreateIndex
CREATE UNIQUE INDEX "course_allocations_section_id_key" ON "course_allocations"("section_id");

-- CreateIndex
CREATE INDEX "course_allocations_faculty_member_id_idx" ON "course_allocations"("faculty_member_id");

-- CreateIndex
CREATE INDEX "focal_person_assignments_focal_person_id_semester_id_idx" ON "focal_person_assignments"("focal_person_id", "semester_id");

-- CreateIndex
CREATE UNIQUE INDEX "focal_person_assignments_course_id_semester_id_key" ON "focal_person_assignments"("course_id", "semester_id");

-- CreateIndex
CREATE UNIQUE INDEX "course_folders_section_id_key" ON "course_folders"("section_id");

-- CreateIndex
CREATE INDEX "course_folders_status_idx" ON "course_folders"("status");

-- CreateIndex
CREATE UNIQUE INDEX "stored_files_storage_key_key" ON "stored_files"("storage_key");

-- CreateIndex
CREATE INDEX "stored_files_uploaded_by_id_idx" ON "stored_files"("uploaded_by_id");

-- CreateIndex
CREATE INDEX "folder_documents_file_id_idx" ON "folder_documents"("file_id");

-- CreateIndex
CREATE UNIQUE INDEX "folder_documents_folder_id_document_type_key" ON "folder_documents"("folder_id", "document_type");

-- CreateIndex
CREATE INDEX "assessments_file_id_idx" ON "assessments"("file_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessments_folder_id_assessment_type_sequence_number_key" ON "assessments"("folder_id", "assessment_type", "sequence_number");

-- CreateIndex
CREATE INDEX "student_samples_file_id_idx" ON "student_samples"("file_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_samples_assessment_id_performance_level_key" ON "student_samples"("assessment_id", "performance_level");

-- CreateIndex
CREATE INDEX "folder_reminders_folder_id_sent_at_idx" ON "folder_reminders"("folder_id", "sent_at");

-- CreateIndex
CREATE INDEX "cac_tasks_assigned_to_id_status_idx" ON "cac_tasks"("assigned_to_id", "status");

-- CreateIndex
CREATE INDEX "cac_tasks_department_id_semester_id_status_idx" ON "cac_tasks"("department_id", "semester_id", "status");

-- CreateIndex
CREATE INDEX "cac_tasks_course_id_idx" ON "cac_tasks"("course_id");

-- CreateIndex
CREATE INDEX "cac_tasks_deadline_idx" ON "cac_tasks"("deadline");

-- CreateIndex
CREATE INDEX "cac_task_updates_task_id_created_at_idx" ON "cac_task_updates"("task_id", "created_at");

-- CreateIndex
CREATE INDEX "cac_task_updates_updated_by_id_idx" ON "cac_task_updates"("updated_by_id");

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_faculty_id_fkey" FOREIGN KEY ("faculty_id") REFERENCES "academic_faculties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programs" ADD CONSTRAINT "programs_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_code_fkey" FOREIGN KEY ("role_code") REFERENCES "roles"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_code_fkey" FOREIGN KEY ("permission_code") REFERENCES "permissions"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignments" ADD CONSTRAINT "role_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignments" ADD CONSTRAINT "role_assignments_role_code_fkey" FOREIGN KEY ("role_code") REFERENCES "roles"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignments" ADD CONSTRAINT "role_assignments_faculty_id_fkey" FOREIGN KEY ("faculty_id") REFERENCES "academic_faculties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignments" ADD CONSTRAINT "role_assignments_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignments" ADD CONSTRAINT "role_assignments_program_id_department_id_fkey" FOREIGN KEY ("program_id", "department_id") REFERENCES "programs"("id", "department_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignments" ADD CONSTRAINT "role_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_assignments" ADD CONSTRAINT "role_assignments_ended_by_id_fkey" FOREIGN KEY ("ended_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_requests" ADD CONSTRAINT "password_reset_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_requests" ADD CONSTRAINT "password_reset_requests_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_prerequisites" ADD CONSTRAINT "course_prerequisites_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_prerequisites" ADD CONSTRAINT "course_prerequisites_prerequisite_course_id_fkey" FOREIGN KEY ("prerequisite_course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "program_courses" ADD CONSTRAINT "program_courses_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "program_courses" ADD CONSTRAINT "program_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_sections" ADD CONSTRAINT "course_sections_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_sections" ADD CONSTRAINT "course_sections_program_id_course_id_fkey" FOREIGN KEY ("program_id", "course_id") REFERENCES "program_courses"("program_id", "course_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_allocations" ADD CONSTRAINT "course_allocations_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "course_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_allocations" ADD CONSTRAINT "course_allocations_faculty_member_id_fkey" FOREIGN KEY ("faculty_member_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_allocations" ADD CONSTRAINT "course_allocations_allocated_by_id_fkey" FOREIGN KEY ("allocated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "focal_person_assignments" ADD CONSTRAINT "focal_person_assignments_focal_person_id_fkey" FOREIGN KEY ("focal_person_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "focal_person_assignments" ADD CONSTRAINT "focal_person_assignments_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "focal_person_assignments" ADD CONSTRAINT "focal_person_assignments_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "focal_person_assignments" ADD CONSTRAINT "focal_person_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_folders" ADD CONSTRAINT "course_folders_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "course_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_folders" ADD CONSTRAINT "course_folders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folder_documents" ADD CONSTRAINT "folder_documents_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "course_folders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folder_documents" ADD CONSTRAINT "folder_documents_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "course_folders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_samples" ADD CONSTRAINT "student_samples_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_samples" ADD CONSTRAINT "student_samples_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_samples" ADD CONSTRAINT "student_samples_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folder_reminders" ADD CONSTRAINT "folder_reminders_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "course_folders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folder_reminders" ADD CONSTRAINT "folder_reminders_sent_by_id_fkey" FOREIGN KEY ("sent_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cac_tasks" ADD CONSTRAINT "cac_tasks_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cac_tasks" ADD CONSTRAINT "cac_tasks_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cac_tasks" ADD CONSTRAINT "cac_tasks_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cac_tasks" ADD CONSTRAINT "cac_tasks_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cac_tasks" ADD CONSTRAINT "cac_tasks_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cac_task_updates" ADD CONSTRAINT "cac_task_updates_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "cac_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cac_task_updates" ADD CONSTRAINT "cac_task_updates_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Business rule constraints (not expressible in Prisma schema)
ALTER TABLE "users"
    ADD CONSTRAINT "users_email_institutional_check" CHECK ("email" = lower("email") AND "email" ~ '^[a-z0-9._%+-]+@comsats\.edu\.pk$'),
    ADD CONSTRAINT "users_employee_id_not_blank_check" CHECK (btrim("employee_id") <> ''),
    ADD CONSTRAINT "users_full_name_not_blank_check" CHECK (btrim("full_name") <> ''),
    ADD CONSTRAINT "users_counters_check" CHECK ("token_version" >= 0 AND "failed_login_attempts" >= 0);

ALTER TABLE "roles"
    ADD CONSTRAINT "roles_rank_positive_check" CHECK ("rank" > 0);

ALTER TABLE "role_assignments"
    ADD CONSTRAINT "role_assignments_scope_check" CHECK (
        CASE "role_code"
            WHEN 'UNIVERSITY_ADMIN' THEN "faculty_id" IS NULL AND "department_id" IS NULL AND "program_id" IS NULL
            WHEN 'DEAN' THEN "faculty_id" IS NOT NULL AND "department_id" IS NULL AND "program_id" IS NULL
            WHEN 'COORDINATOR' THEN "faculty_id" IS NULL AND "department_id" IS NOT NULL AND "program_id" IS NOT NULL
            ELSE "faculty_id" IS NULL AND "department_id" IS NOT NULL AND "program_id" IS NULL
        END
    ),
    ADD CONSTRAINT "role_assignments_cac_position_check" CHECK (("role_code" = 'CAC_MEMBER') = ("cac_position" IS NOT NULL)),
    ADD CONSTRAINT "role_assignments_term_check" CHECK ("end_date" IS NULL OR "end_date" >= "start_date"),
    ADD CONSTRAINT "role_assignments_ended_check" CHECK (("status" = 'ENDED') = ("ended_at" IS NOT NULL));

ALTER TABLE "password_reset_requests"
    ADD CONSTRAINT "password_reset_requests_resolution_check" CHECK (("status" = 'PENDING') = ("resolved_at" IS NULL));

ALTER TABLE "semesters"
    ADD CONSTRAINT "semesters_dates_check" CHECK ("end_date" > "start_date"),
    ADD CONSTRAINT "semesters_year_check" CHECK ("year" BETWEEN 2000 AND 2100),
    ADD CONSTRAINT "semesters_is_current_check" CHECK ("is_current" IS NULL OR "is_current" = true);

ALTER TABLE "courses"
    ADD CONSTRAINT "courses_credit_hours_check" CHECK ("theory_credit_hours" >= 0 AND "lab_credit_hours" >= 0 AND "theory_credit_hours" + "lab_credit_hours" BETWEEN 1 AND 6);

ALTER TABLE "course_prerequisites"
    ADD CONSTRAINT "course_prerequisites_not_self_check" CHECK ("course_id" <> "prerequisite_course_id");

ALTER TABLE "program_courses"
    ADD CONSTRAINT "program_courses_semester_number_check" CHECK ("semester_number" IS NULL OR "semester_number" BETWEEN 1 AND 8);

ALTER TABLE "course_sections"
    ADD CONSTRAINT "course_sections_section_code_not_blank_check" CHECK (btrim("section_code") <> '');

ALTER TABLE "course_folders"
    ADD CONSTRAINT "course_folders_version_check" CHECK ("version" >= 1),
    ADD CONSTRAINT "course_folders_submission_check" CHECK ("status" = 'DRAFT' OR "submitted_at" IS NOT NULL);

ALTER TABLE "stored_files"
    ADD CONSTRAINT "stored_files_size_check" CHECK ("size_bytes" > 0),
    ADD CONSTRAINT "stored_files_checksum_check" CHECK ("checksum_sha256" ~ '^[0-9a-f]{64}$');

ALTER TABLE "assessments"
    ADD CONSTRAINT "assessments_sequence_check" CHECK (
        CASE "assessment_type"
            WHEN 'QUIZ' THEN "sequence_number" BETWEEN 1 AND 4
            WHEN 'ASSIGNMENT' THEN "sequence_number" BETWEEN 1 AND 4
            ELSE "sequence_number" = 1
        END
    ),
    ADD CONSTRAINT "assessments_total_marks_check" CHECK ("total_marks" > 0);

ALTER TABLE "student_samples"
    ADD CONSTRAINT "student_samples_identity_hidden_check" CHECK ("identity_hidden_confirmed" = true),
    ADD CONSTRAINT "student_samples_obtained_marks_check" CHECK ("obtained_marks" >= 0);

ALTER TABLE "cac_tasks"
    ADD CONSTRAINT "cac_tasks_progress_check" CHECK ("progress" BETWEEN 0 AND 100 AND "progress" % 10 = 0),
    ADD CONSTRAINT "cac_tasks_completion_check" CHECK (("status" = 'DONE') = ("completed_at" IS NOT NULL) AND ("status" <> 'DONE' OR "progress" = 100));

ALTER TABLE "cac_task_updates"
    ADD CONSTRAINT "cac_task_updates_progress_check" CHECK ("progress" BETWEEN 0 AND 100 AND "progress" % 10 = 0);

-- Role holder rules: one active Dean per faculty; one active Chairman, HOD and CAC Head per department;
-- one active Coordinator per program; one CAC Secretary per department; single active HOD, CAC Member,
-- Coordinator, Focal Person and Faculty Member assignment per user; no duplicate active assignment.
CREATE FUNCTION "enforce_role_assignment_rules"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    violated_rule TEXT;
BEGIN
    IF NEW."status" <> 'ACTIVE' THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('role_assignments:' || NEW."role_code"::TEXT));

    SELECT CASE
        WHEN NEW."role_code" = 'DEAN' AND existing."faculty_id" = NEW."faculty_id" THEN 'faculty already has an active Dean'
        WHEN NEW."role_code" IN ('CHAIRMAN', 'HOD', 'CAC_HEAD') AND existing."department_id" = NEW."department_id" THEN 'department already has an active holder of this role'
        WHEN NEW."role_code" = 'COORDINATOR' AND existing."program_id" = NEW."program_id" THEN 'program already has an active Coordinator'
        WHEN NEW."cac_position" = 'SECRETARY' AND existing."cac_position" = 'SECRETARY' AND existing."department_id" = NEW."department_id" THEN 'CAC already has a Secretary'
        WHEN existing."user_id" = NEW."user_id" THEN 'user already holds this role'
    END
    INTO violated_rule
    FROM "role_assignments" AS existing
    WHERE existing."id" <> NEW."id"
      AND existing."status" = 'ACTIVE'
      AND existing."role_code" = NEW."role_code"
      AND (
          (NEW."role_code" = 'DEAN' AND existing."faculty_id" = NEW."faculty_id")
          OR (NEW."role_code" IN ('CHAIRMAN', 'HOD', 'CAC_HEAD') AND existing."department_id" = NEW."department_id")
          OR (NEW."role_code" = 'COORDINATOR' AND existing."program_id" = NEW."program_id")
          OR (NEW."cac_position" = 'SECRETARY' AND existing."cac_position" = 'SECRETARY' AND existing."department_id" = NEW."department_id")
          OR (NEW."role_code" IN ('DEAN', 'HOD', 'CAC_MEMBER', 'COORDINATOR', 'FOCAL_PERSON', 'FACULTY_MEMBER', 'UNIVERSITY_ADMIN') AND existing."user_id" = NEW."user_id")
          OR (existing."user_id" = NEW."user_id"
              AND existing."department_id" IS NOT DISTINCT FROM NEW."department_id"
              AND existing."faculty_id" IS NOT DISTINCT FROM NEW."faculty_id")
      )
    LIMIT 1;

    IF violated_rule IS NOT NULL THEN
        RAISE EXCEPTION 'Role assignment rejected: %', violated_rule
            USING ERRCODE = 'unique_violation', CONSTRAINT = 'role_assignments_holder_rule';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "role_assignments_holder_rules"
    BEFORE INSERT OR UPDATE OF "status", "role_code", "user_id", "faculty_id", "department_id", "program_id", "cac_position"
    ON "role_assignments"
    FOR EACH ROW EXECUTE FUNCTION "enforce_role_assignment_rules"();

-- A student sample cannot score more than its assessment's total marks.
CREATE FUNCTION "enforce_sample_marks_limit"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'student_samples' THEN
        IF NEW."obtained_marks" > (SELECT "total_marks" FROM "assessments" WHERE "id" = NEW."assessment_id") THEN
            RAISE EXCEPTION 'Obtained marks exceed the assessment total marks'
                USING ERRCODE = 'check_violation', CONSTRAINT = 'student_samples_marks_limit';
        END IF;
    ELSIF EXISTS (SELECT 1 FROM "student_samples" WHERE "assessment_id" = NEW."id" AND "obtained_marks" > NEW."total_marks") THEN
        RAISE EXCEPTION 'Total marks cannot be lower than marks of uploaded samples'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'student_samples_marks_limit';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "student_samples_marks_limit"
    BEFORE INSERT OR UPDATE OF "obtained_marks", "assessment_id"
    ON "student_samples"
    FOR EACH ROW EXECUTE FUNCTION "enforce_sample_marks_limit"();

CREATE TRIGGER "assessments_marks_limit"
    BEFORE UPDATE OF "total_marks"
    ON "assessments"
    FOR EACH ROW EXECUTE FUNCTION "enforce_sample_marks_limit"();
