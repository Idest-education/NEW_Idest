# Learners, Question Bank, Exams and Custom Graders — Design

Date: 2026-10-18. Status: implemented on branch `feat/learners-exams-graders`.
Builds on `2026-10-11-grading-tool-pivot-design.md`.

## 1. Goal

The tool served teachers only. This adds:

1. A **learner** role for individuals studying on their own (not students of a center), with progress
   tracking and a public question bank to practise from.
2. A **question bank** filled automatically from every graded prompt, with near-duplicates merged.
3. Teacher **exams**: a timed, strict test shared by link; each hand-in is graded into a batch.
4. Teacher **custom graders**: a rubric described in plain words, turned into a grading prompt by an LLM,
   for any level (IELTS down to primary school).

## 2. Decisions

| # | Decision |
| --- | --- |
| D1 | Sign-up asks "learner or teacher" before Clerk's form and sends the choice as `unsafeMetadata.role`. The server trusts it for `learner`, `teacher` and legacy `student`, never `admin`. Existing accounts keep their role. |
| D2 | Learners own their public gradings like teachers do (account quota, history, chat). They have no review, batches, graders or exams, and always use the IELTS grader. |
| D3 | Every prompt from single gradings, batches and exams enters the bank and is public. No filters apart from merging duplicates; admins can hide a question. |
| D4 | Dedup: normalize (lowercase, IELTS boilerplate such as "You should spend about 40 minutes…" and "Write at least 250 words" removed, punctuation collapsed), exact match by `md5`, else `pg_trgm` similarity ≥ 0.75 within the same task type. Measured on samples: rewordings 0.80–1.00, different questions 0.37–0.70. Linking runs after the essay is stored and never blocks grading. |
| D5 | Practice: `POST /grade` with `questionId` uses the bank's prompt and chart, not the client's. The writer blocks paste and drop and has an optional IELTS timer that starts with the first keystroke. |
| D6 | A custom grader keeps the four IELTS JSON keys as fixed slots and renames them. Storage, review, revisions, export and analytics keep their shape; only labels and the scale change. |
| D7 | Scales: 0–9 or 0–10, always in half steps. Overall = mean of the four, rounded like IELTS. |
| D8 | Grader writing: the AI may ask one round of at most four questions; the answered round must produce a grader (`final=true`, enforced by the worker and the server). The teacher reviews and edits the four criteria and the prompt before saving. |
| D9 | Graders are append-only versions (`grader_versions`); a submission records the version it used. Each version gets its own `ai_model_versions` row (`modelVersion` gains `+grader.<versionId>`) and cache key (rule 3). The IELTS boundary re-read is skipped for custom graders. |
| D10 | Custom-grader essays are excluded from `v_assessment_outcomes` (the IELTS benchmark and AI-vs-teacher analytics). |
| D11 | An exam owns a grading batch. Hand-ins become `source=batch` submissions with `sourceRef = { studentLabel, examAttemptId, flags, flagTypes, submitReason }`, so batch detail, review and Excel export work unchanged (plus a flags column). |
| D12 | Exam takers give only a name; no account. They never see scores on the exam page; see D15. |
| D13 | The server owns the clock: deadline set at start, autosave every 15 s, answers accepted until 60 s after the deadline, then the last autosave is handed in (a sweep runs every minute). |
| D14 | Flagged: leaving the page (blur/visibilitychange, debounced as one), leaving full screen, paste/copy/drop attempts, reload. Paste, copy, drop and the context menu are also blocked. At the teacher's limit (default 3, can be off) the attempt is handed in. A web page cannot stop a second device or another app; it can only detect and record leaving the page. |
| D15 | (2026-12-25) Teachers return marked batch and exam work by link: `/r/{submissionId}` opens a `batch` submission only while a teacher result is published. AI drafts stay hidden, and reopening the essay closes the link. The Excel export lists the links. |

## 3. Data

| Table / column | Purpose |
| --- | --- |
| `enum Role` + `learner` | |
| `questions` | `task_type`, `prompt_text`, `prompt_norm` (GIN trigram index), `prompt_hash` (unique with task type), `image_url`, `hidden_at` |
| `submissions.question_id` | bank link |
| `submissions.grader_version_id`, `grading_batches.grader_version_id` | null = IELTS |
| `graders`, `grader_versions`, `grader_drafts` | grader identity, append-only versions (`scale_max` 9 or 10, `criteria` JSONB ×4, `system_prompt`, `brief`, `clarifications`), AI drafts (`pending → questions → pending → ready / failed`) |
| `exams` | task snapshots, `token`, `duration_minutes`, `violation_limit`, `batch_id`, `closed_at` |
| `exam_attempts` | `taker_name`, `started_at`, `deadline_at`, `submitted_at`, `submit_reason`, `draft`, `violations`, `violation_count` |

Migrations: `20261018120000_add_learner_role`, `20261018130000_add_question_bank`,
`20261018140000_add_custom_graders` (also redefines `v_assessment_outcomes`), `20261018150000_add_exams`.
Backfill: `pnpm tsx prisma/backfill-questions.ts`.

## 4. API

| Route | Who |
| --- | --- |
| `GET /questions`, `GET /questions/:id` | public |
| `PATCH /questions/:id` `{hidden}` | admin |
| `GET /grade/progress` | teacher, learner, admin |
| `POST /graders/drafts`, `GET /graders/drafts/:id`, `POST /graders/drafts/:id/answers`, `POST /graders/drafts/:id/save`, `GET/DELETE /graders[/:id]` | teacher, admin |
| `graderId` on `POST /grade` and `POST /batches` | teacher, admin |
| `POST/GET /exams`, `GET /exams/:id`, `POST /exams/:id/close` | teacher, admin |
| `GET /exams/link/:token`, `POST /exams/link/:token/attempts` (Turnstile) | public |
| `GET /exams/attempts/:id`, `PUT …/draft`, `POST …/violations`, `POST …/submit` | public, keyed by the unguessable attempt id |

Queues: `ai_grader_queue` / `ai_grader_results_queue` (`GraderWorker` in `apps/ai-service/grader_builder.py`).
The scoring job gains an optional `grader` object, attached in `RabbitMQService.publishScoringJob`.

## 5. Web

`/sign-up` chooser; `/practice`, `/practice/[id]`; `/progress` (learner nav); `/graders`, `/graders/new`,
`/graders/[id]`; `/exams`, `/exams/new`, `/exams/[id]`; `/x/[token]` (no sidebar). A grader picker sits
beside the submit button on the single grader (teachers), New batch and Create exam.

## 6. Risks

- Everything in the bank is public, including prompts from teachers' batches and essays that look like
  spam; admin hide is the only removal.
- Task 1 prompts that differ only in years or places can merge (D4); the chart is not compared.
- Many takers behind one school IP: the start route allows 60/min per IP and attempt routes skip the
  per-IP throttle.
- Exam strictness is detection, not lockdown (D14).
