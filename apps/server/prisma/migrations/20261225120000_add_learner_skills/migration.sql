-- CreateTable
CREATE TABLE "skill_analyses" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "model_version_id" UUID,
    "status" "ScoringStatus" NOT NULL,
    "ratings" JSONB NOT NULL,
    "errors" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "skill_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learner_profiles" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "model_version_id" UUID NOT NULL,
    "description" JSONB NOT NULL,
    "submission_ids" UUID[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "learner_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "skill_analyses_submission_index" ON "skill_analyses"("submission_id", "created_at");

-- CreateIndex
CREATE INDEX "learner_profiles_owner_index" ON "learner_profiles"("owner_id", "created_at");

-- AddForeignKey
ALTER TABLE "skill_analyses" ADD CONSTRAINT "skill_analyses_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skill_analyses" ADD CONSTRAINT "skill_analyses_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "ai_model_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learner_profiles" ADD CONSTRAINT "learner_profiles_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learner_profiles" ADD CONSTRAINT "learner_profiles_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "ai_model_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
