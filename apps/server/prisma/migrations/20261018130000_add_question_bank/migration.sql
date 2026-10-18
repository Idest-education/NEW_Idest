-- Trigram similarity, used to merge near-duplicate prompts in the question bank.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL,
    "task_type" "TaskType" NOT NULL,
    "prompt_text" TEXT NOT NULL,
    "prompt_norm" TEXT NOT NULL,
    "prompt_hash" CHAR(32) NOT NULL,
    "image_url" TEXT,
    "hidden_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN "question_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "questions_task_type_prompt_hash_key" ON "questions"("task_type", "prompt_hash");

-- CreateIndex
CREATE INDEX "questions_prompt_norm_trgm_index" ON "questions" USING GIN ("prompt_norm" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "submissions_question_id_index" ON "submissions"("question_id");

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
