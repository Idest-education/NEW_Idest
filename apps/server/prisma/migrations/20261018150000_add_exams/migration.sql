-- Teacher exams shared by link, and each taker's attempt with its server-side clock and flags.
-- CreateTable
CREATE TABLE "exams" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "token" VARCHAR(64) NOT NULL,
    "task1_prompt" TEXT,
    "task1_image_url" TEXT,
    "task2_prompt" TEXT,
    "duration_minutes" INTEGER NOT NULL,
    "violation_limit" INTEGER,
    "batch_id" UUID NOT NULL,
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exam_attempts" (
    "id" UUID NOT NULL,
    "exam_id" UUID NOT NULL,
    "taker_name" VARCHAR(120) NOT NULL,
    "client_hash" VARCHAR(64),
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadline_at" TIMESTAMPTZ(6) NOT NULL,
    "submitted_at" TIMESTAMPTZ(6),
    "submit_reason" VARCHAR(20),
    "draft" JSONB NOT NULL DEFAULT '{}',
    "violations" JSONB NOT NULL DEFAULT '[]',
    "violation_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "exam_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "exams_token_key" ON "exams"("token");

-- CreateIndex
CREATE UNIQUE INDEX "exams_batch_id_key" ON "exams"("batch_id");

-- CreateIndex
CREATE INDEX "exams_owner_id_index" ON "exams"("owner_id");

-- CreateIndex
CREATE INDEX "exam_attempts_exam_id_index" ON "exam_attempts"("exam_id");

-- CreateIndex
CREATE INDEX "exam_attempts_open_index" ON "exam_attempts"("submitted_at", "deadline_at");

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exams" ADD CONSTRAINT "exams_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "grading_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exam_attempts" ADD CONSTRAINT "exam_attempts_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- An exam has at least one task; limits stay sane.
ALTER TABLE "exams" ADD CONSTRAINT "exams_has_task_check" CHECK ("task1_prompt" IS NOT NULL OR "task2_prompt" IS NOT NULL);
ALTER TABLE "exams" ADD CONSTRAINT "exams_violation_limit_check" CHECK ("violation_limit" IS NULL OR "violation_limit" > 0);
ALTER TABLE "exams" ADD CONSTRAINT "exams_duration_check" CHECK ("duration_minutes" BETWEEN 1 AND 300);
