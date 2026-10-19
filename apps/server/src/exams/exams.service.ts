import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, Role, SubmissionSource, SubmissionStatus, TaskType, type Exam, type ExamAttempt, type User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CloudinaryService } from '../cloudinary/cloudinary.service.js';
import { RabbitMQService, scoringJobFor } from '../rabbitmq/rabbitmq.service.js';
import { GradersService } from '../graders/graders.service.js';
import { attachQuestion } from '../questions/question-bank.js';
import { detectAbuse } from '../submissions/abuse-detection.js';
import { countWords } from '../grading/grading.service.js';
import { MAX_BATCH_ESSAYS } from '../intake/intake.service.js';
import type { AnswersDto, CreateExamDto, ViolationDto } from './dto/exam.dto.js';

/** After the deadline, answers still arriving this late are accepted (slow networks, the final autosave). */
export const GRACE_MS = 60_000;
/** How often abandoned attempts past their deadline are submitted from their last autosave. */
const SWEEP_MS = 60_000;

type Answers = Partial<Record<TaskType, string>>;
type Violation = { type: string; at: string; receivedAt: string };

/** The tasks an exam has, in order. */
function tasksOf(exam: Pick<Exam, 'task1Prompt' | 'task1ImageUrl' | 'task2Prompt'>) {
  return [
    ...(exam.task1Prompt ? [{ taskType: TaskType.task_1, prompt: exam.task1Prompt, imageUrl: exam.task1ImageUrl }] : []),
    ...(exam.task2Prompt ? [{ taskType: TaskType.task_2, prompt: exam.task2Prompt, imageUrl: null }] : []),
  ];
}

/**
 * Timed exams shared by link. The server owns the clock and the record: it sets the deadline,
 * keeps the autosaved answers and every flagged event, and submits on time, on the taker's
 * request, or at the teacher's violation limit. Submitted answers are graded into the exam's batch.
 */
@Injectable()
export class ExamsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExamsService.name);
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cloudinary: CloudinaryService,
    private readonly rabbitmq: RabbitMQService,
    private readonly graders: GradersService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // --- Teacher -----------------------------------------------------------------------------------

  async create(user: User, dto: CreateExamDto, task1Image?: Express.Multer.File) {
    const [t1, t2] = await Promise.all([
      this.task(TaskType.task_1, dto.task1QuestionId, dto.task1Prompt),
      this.task(TaskType.task_2, dto.task2QuestionId, dto.task2Prompt),
    ]);
    if (!t1 && !t2) throw new BadRequestException({ error: 'exam_needs_a_task' });
    const graderVersionId = dto.graderId ? await this.graders.latestVersionId(user, dto.graderId) : null;
    const upload =
      t1 && !t1.imageUrl && task1Image ? await this.cloudinary.uploadImage(task1Image.buffer, `idest/exams/${user.id}`) : null;
    const task1ImageUrl = t1 ? (t1.imageUrl ?? upload?.secure_url ?? null) : null;
    // The batch shows one task; each essay keeps its own task snapshot.
    const shown = t2 ? { taskType: TaskType.task_2, prompt: t2.prompt, image: null } : { taskType: TaskType.task_1, prompt: t1!.prompt, image: task1ImageUrl };

    const exam = await this.prisma.$transaction(async (tx) => {
      const batch = await tx.gradingBatch.create({
        data: {
          teacherId: user.id,
          name: dto.title.trim(),
          taskType: shown.taskType,
          taskPrompt: shown.prompt,
          taskImageUrl: shown.image,
          taskImagePublicId: shown.image ? (upload?.public_id ?? null) : null,
          graderVersionId,
        },
      });
      return tx.exam.create({
        data: {
          ownerId: user.id,
          title: dto.title.trim(),
          token: randomBytes(24).toString('base64url'),
          task1Prompt: t1?.prompt ?? null,
          task1ImageUrl,
          task2Prompt: t2?.prompt ?? null,
          durationMinutes: dto.durationMinutes,
          violationLimit: dto.violationLimit ?? null,
          batchId: batch.id,
        },
      });
    });
    await this.audit.logEvent({ actorId: user.id, eventType: 'exam.created', entityType: 'exam', entityId: exam.id });
    return exam;
  }

  private async task(taskType: TaskType, questionId?: string, prompt?: string) {
    if (questionId) {
      const q = await this.prisma.question.findFirst({ where: { id: questionId, taskType, hiddenAt: null } });
      if (!q) throw new BadRequestException({ error: 'invalid_question', taskType });
      return { prompt: q.promptText, imageUrl: q.imageUrl };
    }
    const text = prompt?.trim();
    return text ? { prompt: text, imageUrl: null as string | null } : null;
  }

  async list(user: User) {
    const exams = await this.prisma.exam.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { attempts: true } } },
    });
    return exams.map(({ _count, ...e }) => ({ ...e, attemptCount: _count.attempts }));
  }

  async detail(user: User, id: string) {
    await this.sweep(id);
    const exam = await this.prisma.exam.findFirst({
      where: { id, ...(user.role === Role.admin ? {} : { ownerId: user.id }) },
      include: { attempts: { orderBy: { startedAt: 'asc' } } },
    });
    if (!exam) throw new NotFoundException({ error: 'not_found' });
    return { ...exam, attempts: exam.attempts.map(({ clientHash: _c, draft: _d, ...a }) => a) };
  }

  async close(user: User, id: string) {
    const { count } = await this.prisma.exam.updateMany({
      where: { id, ownerId: user.id, closedAt: null },
      data: { closedAt: new Date() },
    });
    if (!count) throw new NotFoundException({ error: 'not_found' });
    return { id, closed: true };
  }

  // --- Taker (public, by link token or attempt id) ------------------------------------------------

  async preview(token: string) {
    const exam = await this.prisma.exam.findUnique({ where: { token }, include: { owner: { select: { displayName: true } } } });
    if (!exam) throw new NotFoundException({ error: 'not_found' });
    // The questions stay hidden until the clock starts.
    return {
      id: exam.id,
      title: exam.title,
      teacher: exam.owner.displayName,
      tasks: tasksOf(exam).map((t) => t.taskType),
      durationMinutes: exam.durationMinutes,
      violationLimit: exam.violationLimit,
      closed: exam.closedAt !== null,
    };
  }

  async start(token: string, name: string, clientHash: string) {
    const exam = await this.prisma.exam.findUnique({ where: { token } });
    if (!exam) throw new NotFoundException({ error: 'not_found' });
    if (exam.closedAt) throw new ConflictException({ error: 'exam_closed' });
    const attempts = await this.prisma.examAttempt.count({ where: { examId: exam.id } });
    if ((attempts + 1) * tasksOf(exam).length > MAX_BATCH_ESSAYS) throw new ConflictException({ error: 'exam_full' });
    const now = new Date();
    const attempt = await this.prisma.examAttempt.create({
      data: {
        examId: exam.id,
        takerName: name.trim(),
        clientHash,
        startedAt: now,
        deadlineAt: new Date(now.getTime() + exam.durationMinutes * 60_000),
      },
    });
    return this.view(attempt, exam);
  }

  /** The attempt as the taker sees it; also how a reloaded page picks up where it was. */
  async resume(id: string) {
    let attempt = await this.open(id, { allowSubmitted: true });
    if (!attempt.submittedAt && this.overdue(attempt)) {
      await this.finalize(id, 'time');
      attempt = await this.open(id, { allowSubmitted: true });
    }
    return this.view(attempt, attempt.exam);
  }

  async saveDraft(id: string, answers: AnswersDto) {
    const attempt = await this.open(id);
    const draft = { ...(attempt.draft as Answers), ...pick(answers) };
    await this.prisma.examAttempt.updateMany({ where: { id, submittedAt: null }, data: { draft } });
    return { savedAt: new Date() };
  }

  /** Records flagged events; reaching the exam's limit submits the attempt. */
  async flag(id: string, events: ViolationDto[]) {
    const attempt = await this.open(id);
    const receivedAt = new Date().toISOString();
    const added: Violation[] = events.map((e) => ({ type: e.type, at: e.at, receivedAt }));
    // One statement, so events arriving together are all counted.
    const [row] = await this.prisma.$queryRaw<{ violation_count: number }[]>`
      UPDATE exam_attempts
      SET violations = violations || ${JSON.stringify(added)}::jsonb, violation_count = violation_count + ${added.length}
      WHERE id = ${id}::uuid AND submitted_at IS NULL
      RETURNING violation_count`;
    const count = row?.violation_count ?? attempt.violationCount;
    const limit = attempt.exam.violationLimit;
    const submitted = row !== undefined && limit !== null && count >= limit;
    if (submitted) await this.finalize(id, 'violations');
    return { violationCount: count, submitted };
  }

  async submit(id: string, answers: AnswersDto) {
    const attempt = await this.open(id, { allowSubmitted: true });
    if (!attempt.submittedAt) {
      // Past the grace period the autosave is the answer, as in a real exam room.
      await this.finalize(id, this.overdue(attempt) ? 'time' : 'taker', this.overdue(attempt) ? undefined : pick(answers));
    }
    return this.resume(id);
  }

  private view(attempt: ExamAttempt, exam: Exam) {
    return {
      id: attempt.id,
      title: exam.title,
      takerName: attempt.takerName,
      deadlineAt: attempt.deadlineAt,
      // The client corrects its own clock with this, so a wrong device time cannot add minutes.
      serverNow: new Date(),
      submittedAt: attempt.submittedAt,
      submitReason: attempt.submitReason,
      violationLimit: exam.violationLimit,
      violationCount: attempt.violationCount,
      draft: attempt.submittedAt ? {} : (attempt.draft as Answers),
      tasks: attempt.submittedAt ? [] : tasksOf(exam),
    };
  }

  private overdue(attempt: Pick<ExamAttempt, 'deadlineAt'>) {
    return Date.now() > attempt.deadlineAt.getTime() + GRACE_MS;
  }

  private async open(id: string, opts: { allowSubmitted?: boolean } = {}) {
    const attempt = await this.prisma.examAttempt.findUnique({ where: { id }, include: { exam: true } });
    if (!attempt) throw new NotFoundException({ error: 'not_found' });
    if (!opts.allowSubmitted && (attempt.submittedAt || this.overdue(attempt))) {
      throw new ConflictException({ error: 'attempt_closed' });
    }
    return attempt;
  }

  /**
   * Submits an attempt once, whoever asks first (taker, clock, violation limit), and grades
   * each non-empty answer into the exam's batch. The flags travel with the essay in sourceRef.
   */
  async finalize(id: string, reason: 'taker' | 'time' | 'violations', answers?: Answers) {
    const created = await this.prisma.$transaction(async (tx) => {
      const attempt = await tx.examAttempt.findUnique({ where: { id }, include: { exam: { include: { batch: true } } } });
      if (!attempt || attempt.submittedAt) return [];
      const final = { ...(attempt.draft as Answers), ...answers };
      const { count } = await tx.examAttempt.updateMany({
        where: { id, submittedAt: null },
        data: { submittedAt: new Date(), submitReason: reason, draft: final },
      });
      if (!count) return [];

      const violations = attempt.violations as Violation[];
      const flagTypes = violations.reduce<Record<string, number>>((m, v) => ({ ...m, [v.type]: (m[v.type] ?? 0) + 1 }), {});
      const { exam } = attempt;
      const rows = [];
      for (const task of tasksOf(exam)) {
        const text = final[task.taskType]?.trim();
        if (!text) continue;
        const wordCount = countWords(text);
        const abuse = detectAbuse(text, wordCount, task.prompt);
        rows.push(
          await tx.submission.create({
            data: {
              source: SubmissionSource.batch,
              ownerId: exam.ownerId,
              batchId: exam.batchId,
              sourceRef: {
                studentLabel: attempt.takerName,
                examAttemptId: attempt.id,
                flags: attempt.violationCount,
                flagTypes,
                submitReason: reason,
              } as Prisma.InputJsonValue,
              taskType: task.taskType,
              taskPrompt: task.prompt,
              taskImageUrl: task.imageUrl,
              essayText: text,
              wordCount,
              graderVersionId: exam.batch.graderVersionId,
              status: abuse ? SubmissionStatus.abuse : SubmissionStatus.submitted,
              abuseReason: abuse ? abuse.reasons.join(',') : null,
              abuseDetails: abuse ? (abuse.details as Prisma.InputJsonValue) : undefined,
            },
          }),
        );
      }
      await tx.auditEvent.create({
        data: {
          eventType: 'exam.attempt_submitted',
          entityType: 'exam_attempt',
          entityId: attempt.id,
          metadata: { examId: exam.id, reason, essays: rows.length, flags: attempt.violationCount },
        },
      });
      return rows;
    });

    for (const submission of created) {
      await attachQuestion(this.prisma, submission);
      if (submission.status !== SubmissionStatus.submitted) continue;
      // Broker down: the essay stays `submitted`, and the batch page offers retry.
      if (await this.rabbitmq.publishScoringJob(scoringJobFor(submission))) {
        await this.prisma.submission.update({ where: { id: submission.id }, data: { status: SubmissionStatus.queued } });
      }
    }
    return created.length;
  }

  /** Submits attempts whose taker never came back, from their last autosave. */
  async sweep(examId?: string) {
    try {
      const overdue = await this.prisma.examAttempt.findMany({
        where: { submittedAt: null, deadlineAt: { lt: new Date(Date.now() - GRACE_MS) }, ...(examId ? { examId } : {}) },
        select: { id: true },
        take: 50,
      });
      for (const { id } of overdue) await this.finalize(id, 'time');
    } catch (err) {
      this.logger.error(`Exam sweep failed: ${(err as Error).message}`);
    }
  }
}

function pick(a: AnswersDto): Answers {
  return {
    ...(a.task_1 !== undefined ? { task_1: a.task_1 } : {}),
    ...(a.task_2 !== undefined ? { task_2: a.task_2 } : {}),
  };
}
