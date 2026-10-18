-- Teacher-made graders: append-only versions, and the drafts the AI writes from a teacher's description.
-- CreateEnum
CREATE TYPE "GraderDraftStatus" AS ENUM ('pending', 'questions', 'ready', 'failed');

-- AlterTable
ALTER TABLE "grading_batches" ADD COLUMN     "grader_version_id" UUID;

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "grader_version_id" UUID;

-- CreateTable
CREATE TABLE "graders" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "graders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grader_versions" (
    "id" UUID NOT NULL,
    "grader_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "level" VARCHAR(80) NOT NULL,
    "scale_max" INTEGER NOT NULL,
    "brief" TEXT NOT NULL,
    "clarifications" JSONB NOT NULL DEFAULT '[]',
    "system_prompt" TEXT NOT NULL,
    "criteria" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grader_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grader_drafts" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "grader_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "level" VARCHAR(80) NOT NULL,
    "scale_max" INTEGER NOT NULL,
    "brief" TEXT NOT NULL,
    "status" "GraderDraftStatus" NOT NULL DEFAULT 'pending',
    "round" INTEGER NOT NULL DEFAULT 1,
    "questions" JSONB,
    "answers" JSONB,
    "result" JSONB,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "grader_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "graders_owner_id_index" ON "graders"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "grader_versions_grader_id_version_key" ON "grader_versions"("grader_id", "version");

-- CreateIndex
CREATE INDEX "grader_drafts_owner_id_index" ON "grader_drafts"("owner_id");

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_grader_version_id_fkey" FOREIGN KEY ("grader_version_id") REFERENCES "grader_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grading_batches" ADD CONSTRAINT "grading_batches_grader_version_id_fkey" FOREIGN KEY ("grader_version_id") REFERENCES "grader_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "graders" ADD CONSTRAINT "graders_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grader_versions" ADD CONSTRAINT "grader_versions_grader_id_fkey" FOREIGN KEY ("grader_id") REFERENCES "graders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grader_drafts" ADD CONSTRAINT "grader_drafts_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grader_drafts" ADD CONSTRAINT "grader_drafts_grader_id_fkey" FOREIGN KEY ("grader_id") REFERENCES "graders"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- The two scales teachers can pick; both in half steps from 0.
ALTER TABLE "grader_versions" ADD CONSTRAINT "grader_versions_scale_max_check" CHECK ("scale_max" IN (9, 10));
ALTER TABLE "grader_drafts" ADD CONSTRAINT "grader_drafts_scale_max_check" CHECK ("scale_max" IN (9, 10));

-- Analytics measure the IELTS grader against teachers, for the benchmark and the
-- CatBoost comparison. Custom graders use other criteria and scales, so their essays
-- stay out. Same body as 20261011120000 plus the final WHERE.
CREATE OR REPLACE VIEW v_assessment_outcomes AS
WITH live_publication AS (
  SELECT DISTINCT ON (submission_id)
         submission_id,
         id          AS published_result_id,
         revision_id,
         published_by,
         published_at
  FROM published_results
  WHERE unpublished_at IS NULL
  ORDER BY submission_id, published_at DESC
),
publish_counts AS (
  SELECT submission_id, count(*)::int AS publish_count
  FROM published_results
  GROUP BY submission_id
),
revision_counts AS (
  SELECT submission_id, count(*)::int AS revision_count
  FROM score_revisions
  GROUP BY submission_id
),
chosen_revision AS (
  SELECT r.*
  FROM score_revisions r
  JOIN live_publication lp ON lp.revision_id = r.id
  UNION ALL
  (
    SELECT DISTINCT ON (r.submission_id) r.*
    FROM score_revisions r
    WHERE NOT EXISTS (
      SELECT 1 FROM live_publication lp WHERE lp.submission_id = r.submission_id
    )
    ORDER BY r.submission_id, r.revision_number DESC
  )
),
latest_tag AS (
  SELECT DISTINCT ON (revision_id)
         revision_id, reason_codes, source, note, tagged_at
  FROM revision_reason_tags
  ORDER BY revision_id, tagged_at DESC
)
SELECT
  cr.submission_id,
  s.assignment_id,
  a.class_id,
  s.student_id,
  cr.revised_by                                            AS teacher_id,
  s.task_type,
  s.attempt_number,
  s.word_count,
  s.submitted_at,

  cr.id                                                    AS revision_id,
  cr.revision_number,
  cr.base_result_id                                        AS ai_result_id,
  lar.id                                                   AS latest_ai_result_id,
  lp.published_result_id,

  -- AI baseline: the scoring_results row this revision was written against.
  (bsr.scores ->> 'task_response')::numeric                AS ai_task_response,
  (bsr.scores ->> 'coherence_cohesion')::numeric           AS ai_coherence_cohesion,
  (bsr.scores ->> 'lexical_resource')::numeric             AS ai_lexical_resource,
  (bsr.scores ->> 'grammatical_range_accuracy')::numeric   AS ai_grammatical_range_accuracy,
  (bsr.scores ->> 'overall')::numeric                      AS ai_overall,

  (cr.final_scores ->> 'task_response')::numeric              AS teacher_task_response,
  (cr.final_scores ->> 'coherence_cohesion')::numeric         AS teacher_coherence_cohesion,
  (cr.final_scores ->> 'lexical_resource')::numeric           AS teacher_lexical_resource,
  (cr.final_scores ->> 'grammatical_range_accuracy')::numeric AS teacher_grammatical_range_accuracy,
  (cr.final_scores ->> 'overall')::numeric                    AS teacher_overall,

  -- NULL exactly when has_ai_baseline is false, because bsr is then NULL.
  (cr.final_scores ->> 'task_response')::numeric
    - (bsr.scores ->> 'task_response')::numeric              AS delta_task_response,
  (cr.final_scores ->> 'coherence_cohesion')::numeric
    - (bsr.scores ->> 'coherence_cohesion')::numeric         AS delta_coherence_cohesion,
  (cr.final_scores ->> 'lexical_resource')::numeric
    - (bsr.scores ->> 'lexical_resource')::numeric           AS delta_lexical_resource,
  (cr.final_scores ->> 'grammatical_range_accuracy')::numeric
    - (bsr.scores ->> 'grammatical_range_accuracy')::numeric AS delta_grammatical_range_accuracy,
  (cr.final_scores ->> 'overall')::numeric
    - (bsr.scores ->> 'overall')::numeric                    AS delta_overall,

  abs((cr.final_scores ->> 'task_response')::numeric
    - (bsr.scores ->> 'task_response')::numeric)              AS abs_delta_task_response,
  abs((cr.final_scores ->> 'coherence_cohesion')::numeric
    - (bsr.scores ->> 'coherence_cohesion')::numeric)         AS abs_delta_coherence_cohesion,
  abs((cr.final_scores ->> 'lexical_resource')::numeric
    - (bsr.scores ->> 'lexical_resource')::numeric)           AS abs_delta_lexical_resource,
  abs((cr.final_scores ->> 'grammatical_range_accuracy')::numeric
    - (bsr.scores ->> 'grammatical_range_accuracy')::numeric) AS abs_delta_grammatical_range_accuracy,
  abs((cr.final_scores ->> 'overall')::numeric
    - (bsr.scores ->> 'overall')::numeric)                    AS abs_delta_overall,

  (cr.base_result_id IS NOT NULL)                          AS has_ai_baseline,

  -- NULL, not false, when there is no baseline: "no AI score to disagree with"
  -- and "agreed with the AI" are never conflated.
  CASE WHEN cr.base_result_id IS NULL THEN NULL ELSE (
       (cr.final_scores ->> 'task_response')::numeric
         IS DISTINCT FROM (bsr.scores ->> 'task_response')::numeric
    OR (cr.final_scores ->> 'coherence_cohesion')::numeric
         IS DISTINCT FROM (bsr.scores ->> 'coherence_cohesion')::numeric
    OR (cr.final_scores ->> 'lexical_resource')::numeric
         IS DISTINCT FROM (bsr.scores ->> 'lexical_resource')::numeric
    OR (cr.final_scores ->> 'grammatical_range_accuracy')::numeric
         IS DISTINCT FROM (bsr.scores ->> 'grammatical_range_accuracy')::numeric
    OR (cr.final_scores ->> 'overall')::numeric
         IS DISTINCT FROM (bsr.scores ->> 'overall')::numeric
  ) END                                                    AS is_override,

  COALESCE(rc.revision_count, 0)                           AS revision_count,

  lt.reason_codes,
  lt.source                                                AS reason_source,
  lt.note                                                  AS reason_note,
  EXTRACT(EPOCH FROM (lt.tagged_at - cr.created_at))::numeric AS tag_latency_seconds,

  -- 'pre_provenance' marks an AI result written before the worker started
  -- sending a model descriptor. Those rows cannot be attributed retroactively
  -- and are excluded from per-model comparison. NULL means there was no AI
  -- result at all, which is a different thing.
  CASE WHEN cr.base_result_id IS NULL THEN NULL
       ELSE COALESCE(bmv.model_name, 'pre_provenance') END     AS model_name,
  CASE WHEN cr.base_result_id IS NULL THEN NULL
       ELSE COALESCE(bmv.model_version, 'pre_provenance') END  AS model_version,

  q.created_at                                             AS queued_at,
  lar.created_at                                           AS scoring_completed_at,
  ro.created_at                                            AS review_opened_at,
  cr.created_at                                            AS revision_created_at,
  lp.published_at,

  -- Wall clock from the enqueue to the result landing; it includes the model
  -- call. scoring_latency_seconds is the model call on its own.
  EXTRACT(EPOCH FROM (lar.created_at - q.created_at))::numeric AS queue_latency_seconds,
  ((lar.processing_metadata ->> 'elapsed_ms')::numeric / 1000.0) AS scoring_latency_seconds,
  EXTRACT(EPOCH FROM (cr.created_at - ro.created_at))::numeric   AS review_duration_seconds,

  (lar.processing_metadata ->> 'elapsed_ms')::int          AS elapsed_ms,
  (lar.processing_metadata ->> 'prompt_tokens')::int       AS prompt_tokens,
  (lar.processing_metadata ->> 'completion_tokens')::int   AS completion_tokens,
  (lar.processing_metadata ->> 'total_tokens')::int        AS total_tokens,

  (lp.submission_id IS NOT NULL)                           AS is_published,
  COALESCE(pc.publish_count, 0)                            AS publish_count,

  -- Student-authored content. The export carries it only behind
  -- include_essays=true; no student email or display name is in this view.
  s.essay_text
FROM chosen_revision cr
JOIN submissions s              ON s.id = cr.submission_id
LEFT JOIN assignments a         ON a.id = s.assignment_id
LEFT JOIN scoring_results bsr   ON bsr.id = cr.base_result_id
LEFT JOIN ai_model_versions bmv ON bmv.id = bsr.model_version_id
LEFT JOIN live_publication lp   ON lp.submission_id = cr.submission_id
LEFT JOIN publish_counts pc     ON pc.submission_id = cr.submission_id
LEFT JOIN revision_counts rc    ON rc.submission_id = cr.submission_id
LEFT JOIN latest_tag lt         ON lt.revision_id = cr.id
-- The latest completed AI result, for timing and cost only. Independent of
-- whether it happened to be this revision's baseline.
LEFT JOIN LATERAL (
  SELECT sr.id, sr.created_at, sr.processing_metadata
  FROM scoring_results sr
  WHERE sr.submission_id = cr.submission_id
    AND sr.scorer_type = 'ai'
    AND sr.status = 'completed'
  ORDER BY sr.created_at DESC
  LIMIT 1
) lar ON TRUE
-- The queue event that actually produced that result. After a retry this is
-- the retry event, not the original enqueue.
LEFT JOIN LATERAL (
  SELECT ae.created_at
  FROM audit_events ae
  WHERE ae.event_type IN ('submission.queued', 'submission.retry_queued')
    AND ae.entity_id = cr.submission_id
    AND (lar.created_at IS NULL OR ae.created_at <= lar.created_at)
  ORDER BY ae.created_at DESC
  LIMIT 1
) q ON TRUE
LEFT JOIN LATERAL (
  SELECT ae.created_at
  FROM audit_events ae
  WHERE ae.event_type = 'submission.review_opened'
    AND ae.entity_id  = cr.submission_id
    AND ae.actor_id   = cr.revised_by
    AND ae.created_at <= cr.created_at
  ORDER BY ae.created_at DESC
  LIMIT 1
) ro ON TRUE
-- Only the built-in IELTS grader is compared with teachers.
WHERE s.grader_version_id IS NULL;
