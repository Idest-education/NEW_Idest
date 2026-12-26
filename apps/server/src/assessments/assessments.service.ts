import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { RabbitMQService } from '../rabbitmq/rabbitmq.service.js';
import { submissionOwnerId } from '../submissions/submission-owner.js';
import { RevisionReasonsService } from '../revision-reasons/revision-reasons.service.js';
import { PersistScoringResultDto } from './dto/persist-scoring-result.dto.js';
import { CreateScoreRevisionDto } from './dto/create-score-revision.dto.js';
import { PublishResultDto } from './dto/publish-result.dto.js';
import { UnpublishResultDto } from './dto/unpublish-result.dto.js';
import { SubmissionStatus, ScorerType, Role } from '@prisma/client';

/** A band in half steps from 0 to `max`: 9 for IELTS, or a custom grader's top (9 or 10). */
function isValidIeltsBand(score: any, max = 9): boolean {
  if (typeof score !== 'number' || isNaN(score)) return false;
  if (score < 0 || score > max) return false;
  return Math.round(score * 2) === score * 2;
}

function validateIeltsScores(scores: Record<string, any>, max = 9) {
  if (!scores || typeof scores !== 'object') {
    throw new BadRequestException('Scores must be a valid object');
  }
  for (const key of Object.keys(scores)) {
    const val = scores[key];
    if (typeof val === 'number') {
      if (!isValidIeltsBand(val, max)) {
        throw new BadRequestException(
          `Invalid score '${val}' for '${key}'. Score must be between 0.0 and ${max}.0 in increments of 0.5`,
        );
      }
    }
  }
}

function calculateScoreChanges(
  baseScores: Record<string, any>,
  newScores: Record<string, any>,
): Record<string, any> {
  const scoreChanges: any[] = [];
  const allKeys = new Set([...Object.keys(baseScores || {}), ...Object.keys(newScores || {})]);
  for (const key of allKeys) {
    const from = baseScores?.[key];
    const to = newScores?.[key];
    if (from !== to) {
      scoreChanges.push({ criterion: key, from, to });
    }
  }
  return { score_changes: scoreChanges };
}

import { SkillsService } from '../skills/skills.service.js';
/**
 * Once a teacher has taken a submission over, a later AI result may not move it.
 * `abuse` is included because clearing or confirming an abuse flag is also a
 * human decision about that submission.
 */
const TEACHER_OWNED_STATUSES: ReadonlySet<SubmissionStatus> = new Set([
  SubmissionStatus.under_review,
  SubmissionStatus.published,
  SubmissionStatus.abuse,
]);

@Injectable()
export class AssessmentPersistenceService implements OnModuleInit {
  private readonly logger = new Logger(AssessmentPersistenceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly rabbitmqService: RabbitMQService,
    private readonly revisionReasons: RevisionReasonsService,
    private readonly skills: SkillsService,
  ) {}

  async onModuleInit() {
    // Automatically consume AI scoring results from RabbitMQ result queue
    await this.rabbitmqService.consumeScoringResults(async (message) => {
      this.logger.log(`Processing scoring result for submission ${message.submissionId} from RabbitMQ`);
      try {
        await this.persistScoringResult({
          submissionId: message.submissionId,
          scorerType: message.scorerType ?? ScorerType.ai,
          status: message.status ?? 'completed',
          scores: message.scores ?? {},
          feedback: message.feedback ?? {},
          rawOutput: message.rawOutput,
          processingMetadata: message.processingMetadata,
          modelVersionId: message.modelVersionId,
          modelDescriptor: message.modelDescriptor,
        });
      } catch (err) {
        this.logger.error(`Failed to auto-persist RabbitMQ scoring result: ${(err as Error).message}`);
      }
    });
  }

  async persistScoringResult(dto: PersistScoringResultDto) {
    // 1. Verify target submission exists (reject orphaned result)
    const submission = await this.prisma.submission.findUnique({
      where: { id: dto.submissionId },
    });
    if (!submission) {
      throw new BadRequestException(`Orphaned scoring result rejected: submissionId ${dto.submissionId} does not exist`);
    }

    // 2. A completed AI result must be attributable to a model version. Either the
    // caller names an existing one, or the scorer describes itself and we upsert it.
    if (dto.scorerType === ScorerType.ai && dto.status === 'completed') {
      if (!dto.modelVersionId && !dto.modelDescriptor) {
        throw new BadRequestException(
          'A completed AI scoring result must carry either modelVersionId or modelDescriptor',
        );
      }
    }
    if (dto.modelVersionId) {
      const modelVer = await this.prisma.aiModelVersion.findUnique({
        where: { id: dto.modelVersionId },
      });
      if (!modelVer) {
        throw new BadRequestException(`Model version ID ${dto.modelVersionId} does not exist`);
      }
    }

    // 3. Check for duplicate AI scoring result if completed
    if (dto.scorerType === ScorerType.ai && dto.status === 'completed') {
      const existingCompletedAiResult = await this.prisma.scoringResult.findFirst({
        where: {
          submissionId: dto.submissionId,
          scorerType: ScorerType.ai,
          status: 'completed',
        },
      });
      if (existingCompletedAiResult) {
        // Prevent duplicate scoring result creation
        return existingCompletedAiResult;
      }
    }

    // 4. Transactionally persist append-only scoring result & update submission status
    const scoringResult = await this.prisma.$transaction(async (tx) => {
      // The upsert shares the transaction with the result row, so a scoring
      // result can never be committed without the model row it points at.
      let modelVersionId = dto.modelVersionId ?? null;
      if (!modelVersionId && dto.modelDescriptor) {
        const d = dto.modelDescriptor;
        const modelVersion = await tx.aiModelVersion.upsert({
          where: {
            modelName_modelVersion: { modelName: d.modelName, modelVersion: d.modelVersion },
          },
          create: {
            modelName: d.modelName,
            modelVersion: d.modelVersion,
            provider: d.provider,
            taskType: d.taskType,
            configuration: d.configuration,
          },
          // Configuration for a given (modelName, modelVersion) is immutable: a
          // changed prompt means a new SCORER_REVISION, not a rewritten row.
          update: {},
        });
        modelVersionId = modelVersion.id;
      }

      const res = await tx.scoringResult.create({
        data: {
          submissionId: dto.submissionId,
          scorerId: dto.scorerId ?? null,
          modelVersionId,
          scorerType: dto.scorerType,
          status: dto.status,
          scores: dto.scores,
          feedback: dto.feedback,
          rawOutput: dto.rawOutput ?? undefined,
          processingMetadata: dto.processingMetadata ?? undefined,
        },
      });

      // A scoring job can still be in the queue while the teacher grades by
      // hand, and land afterwards. Moving the submission then would drag it
      // back out of the teacher's control — observed live, where a stale failed
      // result flipped an already-published submission to `failed`. The teacher
      // is the final authority and their decision must not be lost, so the
      // result is recorded but the status is left alone.
      if (!TEACHER_OWNED_STATUSES.has(submission.status)) {
        const nextStatus =
          dto.status === 'completed' ? SubmissionStatus.scored : SubmissionStatus.failed;
        await tx.submission.update({
          where: { id: dto.submissionId },
          data: { status: nextStatus },
        });
      } else {
        this.logger.warn(
          `Scoring result for submission ${dto.submissionId} arrived after a teacher took it over ` +
            `(status ${submission.status}); recording the result without changing the status.`,
        );
      }

      await tx.auditEvent.create({
        data: {
          actorId: dto.scorerId ?? undefined,
          eventType: dto.status === 'completed' ? 'submission.scoring_completed' : 'submission.scoring_failed',
          entityType: 'submission',
          entityId: dto.submissionId,
          metadata: { scoringResultId: res.id, scorerType: dto.scorerType },
        },
      });

      return res;
    });

    // After the score is safe: a failure here must never cost the learner their bands.
    if (dto.scorerType === ScorerType.ai && dto.status === 'completed') {
      void this.skills
        .enqueue(dto.submissionId)
        .catch((err: Error) => this.logger.warn(`Skills analysis not queued for ${dto.submissionId}: ${err.message}`));
    }

    return scoringResult;
  }

  async createTeacherRevision(teacherId: string, submissionId: string, dto: CreateScoreRevisionDto) {
    const teacher = await this.prisma.user.findUnique({ where: { id: teacherId } });
    if (!teacher || (teacher.role !== Role.teacher && teacher.role !== Role.admin)) {
      throw new ForbiddenException('Only teachers or admins can create score revisions');
    }

    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: { assignment: true, graderVersion: { select: { scaleMax: true } } },
    });
    if (!submission) {
      throw new BadRequestException(`Orphaned revision rejected: submissionId ${submissionId} does not exist`);
    }

    if (teacher.role === Role.teacher && submissionOwnerId(submission) !== teacherId) {
      throw new ForbiddenException('You are not authorized to manage this assignment');
    }

    // A teacher may grade before the AI has scored the essay, or because the AI
    // is unavailable or failed; only a published result requires unpublishing
    // first, since publishing is the one commitment the system treats as final.
    if (submission.status === SubmissionStatus.published) {
      throw new BadRequestException('Unpublish the current result before creating a new revision');
    }

    let baseResult: { scores: unknown } | null = null;
    if (dto.baseResultId) {
      baseResult = await this.prisma.scoringResult.findUnique({
        where: { id: dto.baseResultId },
      });
      if (!baseResult || (baseResult as { submissionId?: string }).submissionId !== submissionId) {
        throw new BadRequestException('Invalid base scoring result for this submission');
      }
    }

    // Validate IELTS score values
    validateIeltsScores(dto.finalScores, submission.graderVersion?.scaleMax ?? 9);

    // Calculate changes if not provided. With no AI result to compare against,
    // every teacher-set criterion is recorded as a change from nothing.
    let changes = dto.changes;
    if (!changes || !changes.score_changes || Object.keys(changes).length === 0) {
      changes = calculateScoreChanges((baseResult?.scores as Record<string, any>) || {}, dto.finalScores);
    }

    const existingRevisions = await this.prisma.scoreRevision.findMany({
      where: { submissionId },
      orderBy: { revisionNumber: 'desc' },
    });

    const nextRevisionNumber = existingRevisions.length + 1;

    const revision = await this.prisma.$transaction(async (tx) => {
      const rev = await tx.scoreRevision.create({
        data: {
          submissionId,
          baseResultId: dto.baseResultId ?? null,
          revisedBy: teacherId,
          revisionNumber: nextRevisionNumber,
          changes,
          finalScores: dto.finalScores,
          finalFeedback: dto.finalFeedback,
          revisionNote: dto.revisionNote ?? null,
        },
      });

      await tx.submission.update({
        where: { id: submissionId },
        data: { status: SubmissionStatus.under_review },
      });

      await tx.auditEvent.create({
        data: {
          actorId: teacherId,
          eventType: 'score_revision.created',
          entityType: 'submission',
          entityId: submissionId,
          metadata: { revisionId: rev.id, revisionNumber: nextRevisionNumber },
        },
      });

      return rev;
    });

    // Read after the transaction commits. The prompt state is advisory, and a
    // failure computing it must never roll back a teacher's revision.
    const reasonPrompt = await this.revisionReasons.promptState(
      teacherId,
      submission.assignmentId
        ? { assignmentId: submission.assignmentId }
        : submission.batchId
          ? { batchId: submission.batchId }
          : { id: submission.id },
    );

    return { ...revision, reasonPrompt };
  }

  async publishResult(teacherId: string, submissionId: string, dto: PublishResultDto) {
    const teacher = await this.prisma.user.findUnique({ where: { id: teacherId } });
    if (!teacher || (teacher.role !== Role.teacher && teacher.role !== Role.admin)) {
      throw new ForbiddenException('Only teachers can publish results');
    }

    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: { assignment: true, graderVersion: { select: { scaleMax: true } } },
    });
    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    if (teacher.role === Role.teacher && submissionOwnerId(submission) !== teacherId) {
      throw new ForbiddenException('You are not authorized to manage this assignment');
    }

    if (submission.status !== SubmissionStatus.under_review) {
      throw new BadRequestException('Submission must be reviewed by teacher before publishing');
    }

    const revision = await this.prisma.scoreRevision.findUnique({
      where: { id: dto.revisionId },
    });
    if (!revision || revision.submissionId !== submissionId) {
      throw new BadRequestException('Invalid revision ID for this submission');
    }

    // Verify required IELTS criteria scores exist
    const scores = revision.finalScores as Record<string, any>;
    const requiredCriteria = ['overall', 'task_response', 'coherence_cohesion', 'lexical_resource', 'grammatical_range_accuracy'];
    for (const crit of requiredCriteria) {
      if (scores[crit] === undefined || scores[crit] === null) {
        throw new BadRequestException(`Missing required criterion score '${crit}' in reviewed result`);
      }
      const max = submission.graderVersion?.scaleMax ?? 9;
      if (!isValidIeltsBand(scores[crit], max)) {
        throw new BadRequestException(`Invalid score '${scores[crit]}' for '${crit}'. Must be between 0.0 and ${max}.0 in steps of 0.5`);
      }
    }

    const publishedResult = await this.prisma.$transaction(async (tx) => {
      // Mark any existing active publication as unpublished (superseded)
      await tx.publishedResult.updateMany({
        where: { submissionId, unpublishedAt: null },
        data: { unpublishedAt: new Date() },
      });

      const pub = await tx.publishedResult.create({
        data: {
          submissionId,
          revisionId: dto.revisionId,
          publishedBy: teacherId,
          finalScores: revision.finalScores as any,
          finalFeedback: revision.finalFeedback as any,
        },
      });

      await tx.submission.update({
        where: { id: submissionId },
        data: { status: SubmissionStatus.published },
      });

      await tx.auditEvent.create({
        data: {
          actorId: teacherId,
          eventType: 'result.published',
          entityType: 'submission',
          entityId: submissionId,
          metadata: { publishedResultId: pub.id },
        },
      });

      return pub;
    });

    return publishedResult;
  }

  async unpublishResult(teacherId: string, submissionId: string, dto?: UnpublishResultDto) {
    const teacher = await this.prisma.user.findUnique({ where: { id: teacherId } });
    if (!teacher || (teacher.role !== Role.teacher && teacher.role !== Role.admin)) {
      throw new ForbiddenException('Only teachers can unpublish results');
    }

    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: { assignment: true, graderVersion: { select: { scaleMax: true } } },
    });
    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    if (teacher.role === Role.teacher && submissionOwnerId(submission) !== teacherId) {
      throw new ForbiddenException('You are not authorized to manage this assignment');
    }

    const activePublished = await this.prisma.publishedResult.findFirst({
      where: { submissionId, unpublishedAt: null },
    });
    if (!activePublished) {
      throw new BadRequestException('No active published result to unpublish');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.publishedResult.update({
        where: { id: activePublished.id },
        data: { unpublishedAt: new Date() },
      });

      await tx.submission.update({
        where: { id: submissionId },
        data: { status: SubmissionStatus.under_review },
      });

      await tx.auditEvent.create({
        data: {
          actorId: teacherId,
          eventType: 'result.unpublished',
          entityType: 'submission',
          entityId: submissionId,
          metadata: { publishedResultId: activePublished.id, reason: dto?.reason ?? null },
        },
      });

      return { message: 'Result successfully unpublished', submissionId, status: SubmissionStatus.under_review };
    });
  }

  async getAssessmentHistory(submissionId: string, userId: string, role: string) {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: { assignment: true, graderVersion: { select: { scaleMax: true } } },
    });
    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    if (role === Role.student) {
      if (submission.studentId !== userId) {
        throw new ForbiddenException('You cannot access another student\'s submission');
      }
      const published = await this.prisma.publishedResult.findFirst({
        where: { submissionId, unpublishedAt: null },
        orderBy: { publishedAt: 'desc' },
      });
      if (!published) {
        return { status: submission.status, publishedResult: null, message: 'Waiting for teacher review' };
      }
      return {
        submissionId,
        attemptNumber: submission.attemptNumber,
        status: submission.status,
        publishedResult: published,
      };
    }

    if (role === Role.teacher && submissionOwnerId(submission) !== userId) {
      throw new ForbiddenException('You are not authorized to access this submission history');
    }

    const scoringResults = await this.prisma.scoringResult.findMany({
      where: { submissionId },
      include: { modelVersion: true },
      orderBy: { createdAt: 'asc' },
    });

    const scoreRevisions = await this.prisma.scoreRevision.findMany({
      where: { submissionId },
      orderBy: { revisionNumber: 'asc' },
    });

    const publishedResults = await this.prisma.publishedResult.findMany({
      where: { submissionId },
      orderBy: { publishedAt: 'asc' },
    });

    const auditEvents = await this.prisma.auditEvent.findMany({
      where: { entityType: 'submission', entityId: submissionId },
      orderBy: { createdAt: 'asc' },
    });

    const timeline = [
      ...scoringResults.map((sr) => ({
        timestamp: sr.createdAt,
        type: 'ai_scoring',
        actor: sr.scorerType === 'ai' ? 'ai_scoring_worker' : sr.scorerId,
        details: sr,
      })),
      ...scoreRevisions.map((rev) => ({
        timestamp: rev.createdAt,
        type: 'teacher_revision',
        actor: rev.revisedBy,
        details: rev,
      })),
      ...publishedResults.map((pub) => ({
        timestamp: pub.publishedAt,
        type: pub.unpublishedAt ? 'published_superseded' : 'published_active',
        actor: pub.publishedBy,
        details: pub,
      })),
    ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    return {
      submission,
      scoringResults,
      scoreRevisions,
      publishedResults,
      timeline,
      auditEvents,
    };
  }
}
