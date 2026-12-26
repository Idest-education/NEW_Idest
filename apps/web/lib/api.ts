import { messages } from "./locale";
import type { ProgressPoint } from "./progress";
import type { LearnerProfile, SkillNote } from "./skills";

// Typed client for the Idest server API. Every call goes through `request`, which
// attaches the Clerk session token and turns error bodies into an ApiError.

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export type TaskType = "task_1" | "task_2";
export type Role = "student" | "teacher" | "admin" | "learner";
export type SubmissionStatus =
  | "submitted"
  | "queued"
  | "scoring"
  | "scored"
  | "under_review"
  | "published"
  | "failed"
  | "abuse";
export type IntakeStatus = "pending" | "extracting" | "extracted" | "failed";

export const CRITERIA = [
  { key: "task_response", short: "TR", name: "Task Response" },
  { key: "coherence_cohesion", short: "CC", name: "Coherence & Cohesion" },
  { key: "lexical_resource", short: "LR", name: "Lexical Resource" },
  { key: "grammatical_range_accuracy", short: "GRA", name: "Grammatical Range & Accuracy" },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];
export type Scores = Record<CriterionKey | "overall", number>;

export interface SentenceFeedback {
  category: string;
  original: string;
  /** What's wrong. */
  explanation: string;
  /** The rewrite. */
  suggestion: string;
}
export interface CriterionFeedback {
  comment: string;
  /** Quotes and reasoning behind the band. Only sent to signed-in viewers. */
  evidence?: string[];
  reasoning?: string;
}
export interface Feedback {
  comment?: string;
  criteria?: Partial<Record<CriterionKey, CriterionFeedback>>;
  sentence_feedback?: SentenceFeedback[];
  /** Results from before per-criterion comments; still stored, still shown. */
  summary?: string;
  strengths?: string[];
  improvements?: string[];
}

/** A teacher's custom grader as results show it: its name, scale and its own names for the four criteria. */
export interface GraderLabel {
  name: string;
  version: number;
  scaleMax: number;
  criteria: { key: CriterionKey; name: string }[];
}

/** "Answers the question" → "AQ": a short tag like TR or CC. */
const initials = (name: string) =>
  name
    .split(/[\s&/-]+/)
    .filter((w) => w.length > 2 || /^[A-Z]/.test(w))
    .map((w) => w[0]!.toUpperCase())
    .join("")
    .slice(0, 3) || name.slice(0, 2).toUpperCase();

/**
 * The name a criterion goes by: the custom grader's own name for that slot, or the IELTS one.
 * Task 1 scores Task Achievement under the same key Task 2 uses for Task Response.
 */
export function criterionName(c: (typeof CRITERIA)[number], taskType: TaskType, grader?: GraderLabel | null) {
  const custom = grader?.criteria.find((x) => x.key === c.key)?.name;
  if (custom) return { short: initials(custom), name: custom };
  return c.key === "task_response" && taskType === "task_1" ? { short: "TA", name: "Task Achievement" } : c;
}

/** Label for a sentence comment's category: a criterion key now, free text in older results. */
export function categoryLabel(category: string, taskType: TaskType, grader?: GraderLabel | null): { short: string; name: string } {
  const c = CRITERIA.find((x) => x.key === category);
  if (c) return criterionName(c, taskType, grader);
  const name = category.replace(/_/g, " ");
  return { short: name, name };
}

export interface GradingResult {
  id: string;
  status: SubmissionStatus;
  taskType: TaskType;
  taskPrompt: string;
  taskImageUrl: string | null;
  essayText: string;
  wordCount: number;
  submittedAt: string;
  /** Null when the built-in IELTS grader scored it. */
  grader: GraderLabel | null;
  result: { by: "ai" | "teacher"; scores: Scores; feedback: Feedback } | null;
}
export interface Quota {
  /** Gradings left in the tighter window. */
  remaining: number;
  limit: number;
  window: "day" | "hour";
}
export interface ChatTurn {
  id: string;
  question: string;
  answer: string | null;
  status: "pending" | "answered" | "failed";
  createdAt: string;
}
export interface ChatThread {
  turns: ChatTurn[];
  limit: number;
  remaining: number;
}
export interface Transcription {
  id: string;
  status: IntakeStatus;
  text: string | null;
  taskPrompt: string | null;
  failed: boolean;
}
export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
/** A question-bank entry: a prompt someone graded, near-duplicates merged. */
export interface Question {
  id: string;
  taskType: TaskType;
  promptText: string;
  imageUrl: string | null;
  createdAt: string;
  timesSeen: number;
}

export interface GraderCriterion {
  key: CriterionKey;
  name: string;
  description: string;
}
export interface GraderVersion {
  id: string;
  version: number;
  level: string;
  scaleMax: number;
  brief: string;
  clarifications: { question: string; answer: string }[];
  systemPrompt: string;
  criteria: GraderCriterion[];
  createdAt: string;
}
export interface Grader {
  id: string;
  name: string;
  createdAt: string;
  latest: GraderVersion;
}
export type GraderDraftStatus = "pending" | "questions" | "ready" | "failed";
export interface GraderDraft {
  id: string;
  graderId: string | null;
  name: string;
  level: string;
  scaleMax: number;
  brief: string;
  status: GraderDraftStatus;
  round: number;
  questions: string[] | null;
  result: { systemPrompt: string; criteria: GraderCriterion[] } | null;
  error: string | null;
}

export interface Exam {
  id: string;
  title: string;
  token: string;
  task1Prompt: string | null;
  task1ImageUrl: string | null;
  task2Prompt: string | null;
  durationMinutes: number;
  violationLimit: number | null;
  batchId: string;
  closedAt: string | null;
  createdAt: string;
  attemptCount?: number;
}
export type ViolationType = "left_page" | "fullscreen_exit" | "paste" | "copy" | "drop" | "reload";
export interface ExamAttemptSummary {
  id: string;
  takerName: string;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  submitReason: "taker" | "time" | "violations" | null;
  violationCount: number;
  violations: { type: ViolationType; at: string }[];
}
export interface ExamPreview {
  id: string;
  title: string;
  teacher: string;
  tasks: TaskType[];
  durationMinutes: number;
  violationLimit: number | null;
  closed: boolean;
}
/** An attempt as its taker sees it. `tasks` and `draft` are empty once it is handed in. */
export interface ExamAttempt {
  id: string;
  title: string;
  takerName: string;
  deadlineAt: string;
  serverNow: string;
  submittedAt: string | null;
  submitReason: ExamAttemptSummary["submitReason"];
  violationLimit: number | null;
  violationCount: number;
  draft: Partial<Record<TaskType, string>>;
  tasks: { taskType: TaskType; prompt: string; imageUrl: string | null }[];
}
export type ExamAnswers = Partial<Record<TaskType, string>>;

export interface MyGrading {
  id: string;
  status: SubmissionStatus;
  taskType: TaskType;
  taskPrompt: string;
  wordCount: number;
  submittedAt: string;
  aiScores: Scores | null;
}

export interface Batch {
  id: string;
  teacherId: string;
  name: string;
  taskType: TaskType;
  taskPrompt: string;
  taskImageUrl: string | null;
  createdAt: string;
}
export interface BatchSummary extends Batch {
  fileCount: number;
  essayCount: number;
  counts: Partial<Record<SubmissionStatus, number>>;
}
export interface BatchFile {
  id: string;
  fileName: string;
  kind: string;
  status: IntakeStatus;
  error: string | null;
  sizeBytes: number;
  createdAt: string;
}
export interface BatchItem {
  id: string;
  status: SubmissionStatus;
  wordCount: number;
  taskType: TaskType;
  sourceFileId: string | null;
  submittedAt: string;
  studentLabel: string | null;
  /** Times an exam taker was flagged; null for uploaded essays. */
  flags: number | null;
  aiScores: Scores | null;
  finalScores: Scores | null;
}
export interface BatchDetail extends Batch {
  grader: GraderLabel | null;
  files: BatchFile[];
  items: BatchItem[];
}

export interface ScoringResult {
  id: string;
  scorerType: "ai" | "teacher";
  status: string;
  scores: Scores;
  feedback: Feedback;
  createdAt: string;
}
export interface ScoreRevision {
  id: string;
  baseResultId: string | null;
  revisionNumber: number;
  changes: { score_changes?: { criterion: string; from: number; to: number }[] } | null;
  finalScores: Scores;
  finalFeedback: Feedback;
  revisionNote: string | null;
  createdAt: string;
}
export interface PublishedResult {
  id: string;
  revisionId: string;
  finalScores: Scores;
  finalFeedback: Feedback;
  publishedAt: string;
  unpublishedAt: string | null;
}
export interface Submission {
  id: string;
  source: "assignment" | "public" | "batch";
  batchId: string | null;
  taskType: TaskType;
  taskPrompt: string;
  taskImageUrl: string | null;
  essayText: string;
  wordCount: number;
  status: SubmissionStatus;
  abuseReason: string | null;
  sourceRef: { studentLabel?: string | null } | null;
  submittedAt: string;
  grader: GraderLabel | null;
  scoringResults: ScoringResult[];
  scoreRevisions: ScoreRevision[];
  publishedResults: PublishedResult[];
}
export interface TimelineEntry {
  timestamp: string;
  type: "ai_scoring" | "teacher_revision" | "published_superseded" | "published_active";
  actor: string | null;
}
export interface History {
  timeline: TimelineEntry[];
}
export interface RevisionInput {
  baseResultId?: string;
  finalScores: Scores;
  finalFeedback: Feedback;
  revisionNote?: string;
}
export interface UntaggedRevision {
  id: string;
  revisionNumber: number;
  changes: ScoreRevision["changes"];
  revisionNote: string | null;
  createdAt: string;
  submission: { id: string; sourceRef: { studentLabel?: string | null } | null };
}
/** Labels live in messages (`reasons.codes`). */
export const REASON_CODES = [
  "ai_too_generous",
  "ai_too_harsh",
  "ai_missed_off_topic",
  "ai_wrong_criterion",
  "ai_feedback_inaccurate",
  "ai_unavailable",
  "minor_polish",
  "other",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export interface Profile {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  status: string;
  createdAt: string;
}
export interface Ticket {
  id: string;
  subject: string;
  message: string;
  status: string;
  statusType: string | null;
  createdAt: string;
  /** Screenshots attached to the ticket (images only). */
  attachments?: { id: string; title?: string; url: string; thumbnailUrl?: string }[];
}
export interface AnalyticsOverview {
  totals: {
    submissionsWithRevision: number;
    publishedCount: number;
    usersCount?: number;
    questionsCount?: number;
  };
  agreement: {
    rowsWithAiBaseline: number;
    overrideCount: number;
    overrideRate: number | null;
    meanAbsDelta: Record<CriterionKey | "overall", number | null>;
  };
  scoring: {
    attempts: number;
    completions: number;
    failures: number;
    retries: number;
    failureRate: number | null;
    meanQueueLatencySeconds: number | null;
    meanScoringLatencySeconds: number | null;
  };
  process: { meanReviewDurationSeconds: number | null; reasonTaggedRate: number | null };
}
export interface ScoringHealthRow {
  day: string;
  modelName: string;
  modelVersion: string;
  attempts: number;
  completions: number;
  failures: number;
  retries: number;
  meanQueueLatencySeconds: number | null;
}

export type ModelStatus = "experimental" | "active" | "retired";
export type UserStatus = "active" | "suspended" | "deleted";
export type Feature = "anonymous_grading" | "bulk_upload";
export type Audience = "all" | "teacher" | "learner";
export const REPORT_REASONS = ["wrong", "offensive", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export interface Announcement {
  id: string;
  message: string;
  audience: Audience;
  createdAt: string;
  endedAt?: string | null;
}
export interface PlatformStatus {
  features: Record<Feature, boolean>;
  announcement: Announcement | null;
}
export interface AdminUserRow {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
}
export interface AdminUser extends AdminUserRow {
  deletedAt: string | null;
  lastActiveAt: string | null;
  counts: { gradings: number; batches: number; graders: number; exams: number; revisions: number };
}
export interface AdminEssayRow {
  id: string;
  source: Submission["source"];
  status: SubmissionStatus;
  taskType: TaskType;
  taskPrompt: string;
  wordCount: number;
  submittedAt: string;
  aiScores: Scores | null;
}
/** Every published result, live or taken back, plus who wrote the essay and any follow-up chat. */
export interface AdminSubmission extends Submission {
  owner: AdminUserRow | null;
  student: AdminUserRow | null;
  chatTurns: ChatTurn[];
}
export interface AdminQuestion extends Question {
  hiddenAt: string | null;
}
export interface AdminReport {
  id: string;
  reporter: { id: string; email: string } | null;
  entityType: "question" | "exam";
  entityId: string;
  reason: ReportReason;
  details: string | null;
  status: "open" | "resolved" | "dismissed";
  resolvedAt: string | null;
  createdAt: string;
  question: { id: string; promptText: string; hiddenAt: string | null } | null;
  exam: { id: string; title: string; closedAt: string | null; owner: { id: string; email: string } } | null;
}
type Owner = { id: string; email: string; displayName: string };
export interface AdminExam {
  id: string;
  title: string;
  task1Prompt: string | null;
  task2Prompt: string | null;
  durationMinutes: number;
  closedAt: string | null;
  createdAt: string;
  owner: Owner;
  attemptCount: number;
}
export interface AdminGrader {
  id: string;
  name: string;
  archivedAt: string | null;
  createdAt: string;
  owner: Owner;
  latest: { version: number; level: string; brief: string; scaleMax: number } | null;
}
export interface ModelVersion {
  id: string;
  modelName: string;
  modelVersion: string;
  provider: string;
  taskType: string;
  configuration: unknown;
  status: ModelStatus;
  createdAt: string;
  resultCount: number;
}
export interface Activity {
  days: number;
  usersByRole: Partial<Record<Role, number>>;
  signupsByRole: Partial<Record<Role, number>>;
  gradingsPerDay: ({ day: string } & Partial<Record<Submission["source"], number>>)[];
  activeTeachers: number;
  examsTaken: number;
  anonymousGradings: number;
}
export interface SurveyNumbers {
  responses: number;
  umuxLite: number | null;
  nps: number | null;
  npsAnswers: number;
}
export type SurveySummary = Record<"all" | "teacher" | "student", SurveyNumbers>;
export interface AuditRow {
  id: string;
  actor: { id: string; email: string } | null;
  eventType: string;
  entityType: string;
  entityId: string;
  metadata: unknown;
  createdAt: string;
}
export interface HeavyClient {
  clientHash: string;
  gradings: number;
  transcriptions: number;
  lastAt: string;
  blocked: boolean;
}
export interface BlockedClient {
  id: string;
  clientHash: string;
  reason: string | null;
  createdAt: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    readonly body: unknown,
  ) {
    super(errorMessage(status, code, body));
    this.name = "ApiError";
  }
}

function errorMessage(status: number, code: string | null, body: unknown): string {
  const t = messages().errors;
  if (code && t.codes[code]) return t.codes[code];
  if (status === 429) return t.tooMany;
  if (status === 401) return t.sessionEnded;
  if (status === 403) return t.noAccess;
  if (status === 0) return t.offline;
  const message = (body as { message?: unknown } | null)?.message;
  if (status === 400 && typeof message === "string") return message;
  if (status === 400 && Array.isArray(message)) return String(message[0]);
  return t.server;
}

/** Friendly copy for anything a call can throw. */
export function describeError(err: unknown): string {
  return err instanceof Error ? err.message : messages().errors.unknown;
}

type GetToken = () => Promise<string | null>;
type Body = { json?: unknown; form?: FormData; captcha?: string };

export function createApi(getToken: GetToken, base = API_URL, fetcher: typeof fetch = fetch) {
  async function send(method: string, path: string, body: Body = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body.captcha) headers["CF-Turnstile-Response"] = body.captcha;
    let payload: BodyInit | undefined = body.form;
    if (body.json !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body.json);
    }
    let res: Response;
    try {
      res = await fetcher(`${base}${path}`, { method, headers, body: payload });
    } catch {
      throw new ApiError(0, null, null);
    }
    if (!res.ok) {
      const data: unknown = await res.json().catch(() => null);
      const code = (data as { error?: unknown } | null)?.error;
      // Nest's own errors use `error` for the HTTP reason phrase ("Bad Request"), not a code.
      const isCode = typeof code === "string" && /^[a-z_]+$/.test(code);
      throw new ApiError(res.status, isCode ? code : null, data);
    }
    return res;
  }

  async function call<T>(method: string, path: string, body?: Body): Promise<T> {
    const res = await send(method, path, body);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  async function download(path: string, fallbackName: string): Promise<{ blob: Blob; fileName: string }> {
    const res = await send("GET", path);
    const header = res.headers.get("Content-Disposition") ?? "";
    const encoded = /filename\*=UTF-8''([^;]+)/.exec(header)?.[1];
    const plain = /filename="([^"]+)"/.exec(header)?.[1];
    return { blob: await res.blob(), fileName: encoded ? decodeURIComponent(encoded) : (plain ?? fallbackName) };
  }

  const qs = (q: Record<string, string | number | undefined>) =>
    new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v ? [[k, String(v)]] : []))).toString();

  const form = (fields: Record<string, string | Blob | Blob[] | undefined>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      for (const v of Array.isArray(value) ? value : [value]) data.append(key, v);
    }
    return data;
  };

  return {
    grade: (input: {
      taskType: TaskType;
      taskPrompt: string;
      essayText: string;
      idempotencyKey: string;
      transcriptionId?: string;
      questionId?: string;
      graderId?: string;
      taskImage?: File;
    }, captcha?: string) =>
      call<{ id: string; status: SubmissionStatus }>("POST", "/grade", {
        form: form({ ...input }),
        captcha,
      }),
    transcribe: (images: File[], captcha?: string) =>
      call<{ id: string; status: IntakeStatus }>("POST", "/grade/transcribe", { form: form({ images }), captcha }),
    transcription: (id: string) => call<Transcription>("GET", `/grade/transcribe/${id}`),
    result: (id: string) => call<GradingResult>("GET", `/grade/${id}`),
    retryGrading: (id: string) => call<{ id: string; status: SubmissionStatus }>("POST", `/grade/${id}/retry`),
    quota: () => call<Quota>("GET", "/grade/quota"),
    chat: (id: string) => call<ChatThread>("GET", `/grade/${id}/chat`),
    ask: (id: string, question: string) => call<ChatTurn>("POST", `/grade/${id}/chat`, { json: { question } }),
    questions: (q: { page: number; limit: number; taskType?: TaskType; q?: string; sort?: "popular" | "new" }) =>
      call<Page<Question>>("GET", `/questions?${new URLSearchParams(
        Object.entries(q).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])),
      )}`),
    question: (id: string) => call<Question>("GET", `/questions/${id}`),
    graders: () => call<Grader[]>("GET", "/graders"),
    grader: (id: string) => call<Grader>("GET", `/graders/${id}`),
    archiveGrader: (id: string) => call<unknown>("DELETE", `/graders/${id}`),
    createGraderDraft: (input: { name: string; level: string; scaleMax: number; brief: string; graderId?: string }) =>
      call<GraderDraft>("POST", "/graders/drafts", { json: input }),
    graderDraft: (id: string) => call<GraderDraft>("GET", `/graders/drafts/${id}`),
    answerGraderDraft: (id: string, answers: string[]) =>
      call<GraderDraft>("POST", `/graders/drafts/${id}/answers`, { json: { answers } }),
    saveGraderDraft: (id: string, input: { systemPrompt: string; criteria: GraderCriterion[] }) =>
      call<Grader>("POST", `/graders/drafts/${id}/save`, { json: input }),
    exams: () => call<Exam[]>("GET", "/exams"),
    exam: (id: string) => call<Exam & { attempts: ExamAttemptSummary[] }>("GET", `/exams/${id}`),
    createExam: (input: {
      title: string;
      durationMinutes: number;
      violationLimit?: number;
      graderId?: string;
      task1QuestionId?: string;
      task1Prompt?: string;
      task1Image?: File;
      task2QuestionId?: string;
      task2Prompt?: string;
    }) =>
      call<Exam>("POST", "/exams", {
        form: form(Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === "number" ? String(v) : v]))),
      }),
    closeExam: (id: string) => call<unknown>("POST", `/exams/${id}/close`),
    examPreview: (token: string) => call<ExamPreview>("GET", `/exams/link/${encodeURIComponent(token)}`),
    startExam: (token: string, name: string, captcha?: string) =>
      call<ExamAttempt>("POST", `/exams/link/${encodeURIComponent(token)}/attempts`, { json: { name }, captcha }),
    attempt: (id: string) => call<ExamAttempt>("GET", `/exams/attempts/${id}`),
    saveAttempt: (id: string, answers: ExamAnswers) => call<unknown>("PUT", `/exams/attempts/${id}/draft`, { json: answers }),
    flagAttempt: (id: string, events: { type: ViolationType; at: string }[]) =>
      call<{ violationCount: number; submitted: boolean }>("POST", `/exams/attempts/${id}/violations`, { json: { events } }),
    submitAttempt: (id: string, answers: ExamAnswers) =>
      call<ExamAttempt>("POST", `/exams/attempts/${id}/submit`, { json: answers }),
    progress: () => call<ProgressPoint[]>("GET", "/grade/progress"),
    skillProfile: () => call<LearnerProfile>("GET", "/skills/profile"),
    skillNote: (id: string) => call<SkillNote>("GET", `/skills/note/${id}`),
    mine: (page = 1, limit = 50) => call<Page<MyGrading>>("GET", `/grade/mine?page=${page}&limit=${limit}`),

    batches: () => call<BatchSummary[]>("GET", "/batches"),
    batch: (id: string) => call<BatchDetail>("GET", `/batches/${id}`),
    createBatch: (input: { name: string; taskType: TaskType; taskPrompt: string; taskImage?: File; graderId?: string }) =>
      call<Batch>("POST", "/batches", { form: form({ ...input }) }),
    addFiles: (id: string, files: File[]) =>
      call<Pick<BatchFile, "id" | "fileName" | "kind" | "status">[]>("POST", `/batches/${id}/files`, {
        form: form({ files }),
      }),
    retryBatch: (id: string) => call<{ files: number; essays: number }>("POST", `/batches/${id}/retry`),
    exportBatch: (id: string) => download(`/batches/${id}/export`, "scores.xlsx"),
    untagged: (batchId: string) => call<UntaggedRevision[]>("GET", `/batches/${batchId}/revisions/untagged`),
    tagRevisions: (input: { revisionIds: string[]; reasonCodes: ReasonCode[]; note?: string }) =>
      call<unknown>("POST", "/revision-reasons/batch", { json: input }),

    submission: (id: string) => call<Submission>("GET", `/submissions/${id}`),
    history: (id: string) => call<History>("GET", `/submissions/${id}/history`),
    saveRevision: (id: string, input: RevisionInput) =>
      call<ScoreRevision>("POST", `/submissions/${id}/revisions`, { json: input }),
    publish: (id: string, revisionId: string) =>
      call<PublishedResult>("POST", `/submissions/${id}/publish`, { json: { revisionId } }),
    unpublish: (id: string, reason?: string) =>
      call<unknown>("POST", `/submissions/${id}/unpublish`, { json: reason ? { reason } : {} }),
    retryScoring: (id: string) => call<unknown>("POST", `/submissions/${id}/retry-scoring`),
    abuseReview: (id: string, decision: "confirm" | "reject", action?: "requeue" | "manual") =>
      call<unknown>("POST", `/submissions/${id}/abuse-review`, { json: action ? { decision, action } : { decision } }),
    reviewSession: (id: string) => call<unknown>("POST", `/submissions/${id}/review-session`),

    me: () => call<Profile>("GET", "/users/me"),
    updateMe: (displayName: string) => call<Profile>("PATCH", "/users/me", { json: { displayName } }),
    deleteMe: (confirmEmail: string) => call<{ message: string }>("DELETE", "/users/me", { json: { confirmEmail } }),
    tickets: () => call<Ticket[]>("GET", "/support/tickets"),
    createTicket: (input: { subject: string; message: string; images?: File[] }) =>
      call<Ticket>("POST", "/support/tickets", { form: form({ ...input }) }),

    overview: () => call<AnalyticsOverview>("GET", "/analytics/overview"),
    scoringHealth: () => call<ScoringHealthRow[]>("GET", "/analytics/scoring-health"),
    exportAnalytics: (format: "csv" | "jsonl") =>
      download(`/analytics/export?format=${format}`, `assessment-outcomes.${format}`),
    platformStatus: () => call<PlatformStatus>("GET", "/platform/status"),
    report: (input: { entityType: "question" | "exam"; entityId: string; reason: ReportReason; details?: string }) =>
      call<{ id: string }>("POST", "/reports", { json: input }),
    exportFeedback: (format: "csv" | "sps") => download(`/feedback/export?format=${format}`, `feedback.${format}`),

    admin: {
      users: (q: { page: number; limit?: number; q?: string; role?: string; status?: string }) =>
        call<Page<AdminUserRow>>("GET", `/admin/users?${qs(q)}`),
      user: (id: string) => call<AdminUser>("GET", `/admin/users/${id}`),
      userEssays: (id: string, page: number, limit: number) =>
        call<Page<AdminEssayRow>>("GET", `/admin/users/${id}/submissions?${qs({ page, limit })}`),
      setRole: (id: string, role: Role) => call<unknown>("PATCH", `/admin/users/${id}/role`, { json: { role } }),
      suspend: (id: string) => call<unknown>("POST", `/admin/users/${id}/suspend`),
      reactivate: (id: string) => call<unknown>("POST", `/admin/users/${id}/reactivate`),
      deleteUser: (id: string, confirmEmail: string) =>
        call<unknown>("DELETE", `/admin/users/${id}`, { json: { confirmEmail } }),
      impersonate: (id: string) => call<{ token: string | null; url: string | null }>("POST", `/admin/users/${id}/impersonate`),
      submission: (id: string) => call<AdminSubmission>("GET", `/admin/submissions/${id}`),

      questions: (q: { page: number; limit?: number; q?: string; taskType?: TaskType; shown?: "all" | "visible" | "hidden" }) =>
        call<Page<AdminQuestion>>("GET", `/admin/questions?${qs(q)}`),
      createQuestion: (input: { taskType: TaskType; promptText: string; image?: File }) =>
        call<AdminQuestion>("POST", "/admin/questions", { form: form({ ...input }) }),
      setQuestionHidden: (id: string, hidden: boolean) =>
        call<unknown>("PATCH", `/admin/questions/${id}`, { json: { hidden } }),
      mergeQuestion: (id: string, intoId: string) =>
        call<{ essaysMoved: number }>("POST", `/admin/questions/${id}/merge`, { json: { intoId } }),

      reports: (q: { page: number; limit?: number; status?: string }) =>
        call<Page<AdminReport>>("GET", `/admin/reports?${qs(q)}`),
      resolveReport: (id: string, status: "resolved" | "dismissed") =>
        call<unknown>("PATCH", `/admin/reports/${id}`, { json: { status } }),
      exams: (q: { page: number; limit?: number; q?: string }) => call<Page<AdminExam>>("GET", `/admin/exams?${qs(q)}`),
      closeExam: (id: string) => call<unknown>("POST", `/admin/exams/${id}/close`),
      graders: (q: { page: number; limit?: number; q?: string }) =>
        call<Page<AdminGrader>>("GET", `/admin/graders?${qs(q)}`),
      archiveGrader: (id: string) => call<unknown>("POST", `/admin/graders/${id}/archive`),

      models: () => call<ModelVersion[]>("GET", "/admin/models"),
      setModelStatus: (id: string, status: ModelStatus) =>
        call<unknown>("PATCH", `/admin/models/${id}`, { json: { status } }),

      activity: (days = 30) => call<Activity>("GET", `/admin/activity?days=${days}`),
      survey: () => call<SurveySummary>("GET", "/admin/survey"),

      audit: (q: { page: number; limit?: number; actorId?: string; eventType?: string; entityId?: string; from?: string; to?: string }) =>
        call<Page<AuditRow>>("GET", `/admin/audit?${qs(q)}`),
      eventTypes: () => call<string[]>("GET", "/admin/audit/event-types"),

      heavyClients: (hours = 24) => call<HeavyClient[]>("GET", `/admin/abuse/clients?hours=${hours}`),
      blocks: () => call<BlockedClient[]>("GET", "/admin/abuse/blocks"),
      block: (clientHash: string, reason?: string) =>
        call<unknown>("POST", "/admin/abuse/blocks", { json: reason ? { clientHash, reason } : { clientHash } }),
      unblock: (clientHash: string) => call<unknown>("DELETE", `/admin/abuse/blocks/${clientHash}`),

      announcements: () => call<Announcement[]>("GET", "/admin/announcements"),
      announce: (message: string, audience: Audience) =>
        call<Announcement>("POST", "/admin/announcements", { json: { message, audience } }),
      endAnnouncement: (id: string) => call<unknown>("POST", `/admin/announcements/${id}/end`),
      features: () => call<Record<Feature, boolean>>("GET", "/admin/features"),
      setFeature: (key: Feature, enabled: boolean) =>
        call<Record<Feature, boolean>>("PUT", "/admin/features", { json: { key, enabled } }),
    },
  };
}

export type Api = ReturnType<typeof createApi>;
