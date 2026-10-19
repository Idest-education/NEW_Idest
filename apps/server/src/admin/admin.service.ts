import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import {
  Prisma,
  ReportEntity,
  Role,
  SubmissionSource,
  UserStatus,
  type ModelStatus,
  type ReportStatus,
  type TaskType,
  type User,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CloudinaryService } from '../cloudinary/cloudinary.service.js';
import { CLERK_CLIENT, type ClerkClient } from '../auth/clerk-client.provider.js';
import { GRADER_LABEL, graderLabel } from '../graders/graders.service.js';
import { normalizePrompt } from '../questions/question-bank.js';
import { PlatformService, type Audience, type Feature } from '../platform/platform.service.js';
import { pageOf, paging, surveySummary } from './summaries.js';
import type {
  AuditQueryDto,
  ListAdminQuestionsDto,
  ListReportsDto,
  ListUsersDto,
  SearchPageDto,
  SetRoleDto,
} from './dto/admin.dto.js';

const USER_ROW = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  status: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Everything behind /admin. Every change is written to audit_events with the admin as actor.
 * Admins never edit scores: AI results, revisions and published results stay the teacher's.
 */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cloudinary: CloudinaryService,
    private readonly platform: PlatformService,
    @Inject(CLERK_CLIENT) private readonly clerk: ClerkClient,
  ) {}

  private log(admin: User, eventType: string, entityType: string, entityId: string, metadata?: Prisma.InputJsonValue) {
    return this.audit.logEvent({ actorId: admin.id, eventType, entityType, entityId, metadata });
  }

  // --- Users -----------------------------------------------------------------------------------

  async users(query: ListUsersDto) {
    const { page, take, skip } = paging(query);
    const q = query.q?.trim();
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role as Role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { displayName: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip, take, select: USER_ROW }),
    ]);
    return pageOf(rows, total, page, take);
  }

  private async target(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException({ error: 'not_found' });
    return user;
  }

  /** Admins act on other accounts only, so nobody locks themselves out. */
  private async other(admin: User, id: string) {
    if (id === admin.id) throw new BadRequestException({ error: 'cannot_change_self' });
    return this.target(id);
  }

  async user(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...USER_ROW,
        deletedAt: true,
        _count: {
          select: {
            ownedSubmissions: true,
            submissions: true,
            gradingBatches: true,
            graders: true,
            exams: true,
            scoreRevisions: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException({ error: 'not_found' });
    const last = await this.prisma.auditEvent.findFirst({
      where: { actorId: id },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const { _count, ...rest } = user;
    return {
      ...rest,
      lastActiveAt: last?.createdAt ?? null,
      counts: {
        gradings: _count.ownedSubmissions + _count.submissions,
        batches: _count.gradingBatches,
        graders: _count.graders,
        exams: _count.exams,
        revisions: _count.scoreRevisions,
      },
    };
  }

  /** Essays the user graded through the tool, or submitted as a legacy class student. */
  async userSubmissions(id: string, query: { page?: number; limit?: number }) {
    await this.target(id);
    const { page, take, skip } = paging(query);
    const where: Prisma.SubmissionWhereInput = { OR: [{ ownerId: id }, { studentId: id }] };
    const [total, rows] = await Promise.all([
      this.prisma.submission.count({ where }),
      this.prisma.submission.findMany({
        where,
        orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        select: {
          id: true,
          source: true,
          status: true,
          taskType: true,
          taskPrompt: true,
          wordCount: true,
          submittedAt: true,
          scoringResults: { orderBy: { createdAt: 'desc' }, take: 1, select: { scores: true } },
        },
      }),
    ]);
    const data = rows.map(({ scoringResults, ...s }) => ({ ...s, aiScores: scoringResults[0]?.scores ?? null }));
    return pageOf(data, total, page, take);
  }

  async setRole(admin: User, id: string, dto: SetRoleDto) {
    const user = await this.other(admin, id);
    if (user.role === dto.role) return { id, role: user.role };
    try {
      await this.clerk.users.updateUserMetadata(user.clerkUserId, { publicMetadata: { role: dto.role } });
    } catch (err) {
      this.logger.error(`Clerk role mirror failed for ${user.clerkUserId}`, err as Error);
      throw new BadGatewayException({ error: 'auth_provider_failed' });
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { role: dto.role } }),
      this.prisma.auditEvent.create({
        data: {
          actorId: admin.id,
          eventType: 'admin.user_role_changed',
          entityType: 'user',
          entityId: id,
          metadata: { from: user.role, to: dto.role },
        },
      }),
    ]);
    return { id, role: dto.role };
  }

  /** Suspended users can neither sign in (Clerk ban) nor call the API (status check in RolesGuard). */
  async setSuspended(admin: User, id: string, suspended: boolean) {
    const user = await this.other(admin, id);
    if (user.status === UserStatus.deleted) throw new ConflictException({ error: 'user_deleted' });
    try {
      if (suspended) await this.clerk.users.banUser(user.clerkUserId);
      else await this.clerk.users.unbanUser(user.clerkUserId);
    } catch (err) {
      this.logger.error(`Clerk ban toggle failed for ${user.clerkUserId}`, err as Error);
      throw new BadGatewayException({ error: 'auth_provider_failed' });
    }
    const status = suspended ? UserStatus.suspended : UserStatus.active;
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { status } }),
      this.prisma.auditEvent.create({
        data: {
          actorId: admin.id,
          eventType: suspended ? 'admin.user_suspended' : 'admin.user_reactivated',
          entityType: 'user',
          entityId: id,
        },
      }),
    ]);
    return { id, status };
  }

  /** Closes the account. Rows stay (history is append-only); the Clerk login is deleted. */
  async deleteUser(admin: User, id: string, confirmEmail: string) {
    const user = await this.other(admin, id);
    if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      throw new BadRequestException({ error: 'email_mismatch' });
    }
    if (user.status === UserStatus.deleted) return { id, status: user.status };
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { status: UserStatus.deleted, deletedAt: new Date() } }),
      this.prisma.auditEvent.create({
        data: { actorId: admin.id, eventType: 'admin.user_deleted', entityType: 'user', entityId: id },
      }),
    ]);
    try {
      await this.clerk.users.deleteUser(user.clerkUserId);
    } catch (err) {
      // The account is already refused by RolesGuard; a stale Clerk login can't reach anything.
      this.logger.error(`Clerk delete failed for ${user.clerkUserId}`, err as Error);
    }
    return { id, status: UserStatus.deleted };
  }

  /** A one-time sign-in link that opens a 30-minute session as the user. Not for other admins. */
  async impersonate(admin: User, id: string) {
    const user = await this.other(admin, id);
    if (user.role === Role.admin) throw new BadRequestException({ error: 'cannot_impersonate_admin' });
    if (user.status !== UserStatus.active) throw new ConflictException({ error: 'user_not_active' });
    let token: { token?: string | null; url?: string | null };
    try {
      token = await this.clerk.actorTokens.create({
        userId: user.clerkUserId,
        actor: { sub: admin.clerkUserId },
        expiresInSeconds: 600,
        sessionMaxDurationInSeconds: 1800,
      });
    } catch (err) {
      this.logger.error(`Clerk actor token failed for ${user.clerkUserId}`, err as Error);
      throw new BadGatewayException({ error: 'auth_provider_failed' });
    }
    await this.log(admin, 'admin.impersonation_started', 'user', id);
    return { token: token.token ?? null, url: token.url ?? null };
  }

  // --- Essays ----------------------------------------------------------------------------------

  /** Any essay, read-only, with who wrote it. Every view is logged. */
  async submission(admin: User, id: string) {
    const submission = await this.prisma.submission.findUnique({
      where: { id },
      include: {
        owner: { select: USER_ROW },
        student: { select: USER_ROW },
        scoringResults: { orderBy: { createdAt: 'desc' } },
        scoreRevisions: { orderBy: { revisionNumber: 'desc' } },
        publishedResults: { orderBy: { publishedAt: 'desc' } },
        chatTurns: { orderBy: { createdAt: 'asc' }, select: { id: true, question: true, answer: true, status: true, createdAt: true } },
        graderVersion: GRADER_LABEL,
      },
    });
    if (!submission) throw new NotFoundException({ error: 'not_found' });
    await this.log(admin, 'admin.submission_viewed', 'submission', id);
    const { graderVersion, clientHash: _c, ...rest } = submission;
    return { ...rest, grader: graderLabel(graderVersion) };
  }

  // --- Question bank ---------------------------------------------------------------------------

  async questions(query: ListAdminQuestionsDto) {
    const { page, take, skip } = paging(query);
    const q = query.q?.trim();
    const where: Prisma.QuestionWhereInput = {
      ...(query.taskType ? { taskType: query.taskType } : {}),
      ...(query.shown === 'hidden' ? { hiddenAt: { not: null } } : query.shown === 'visible' ? { hiddenAt: null } : {}),
      ...(q ? { promptText: { contains: q, mode: 'insensitive' } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.question.count({ where }),
      this.prisma.question.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        select: {
          id: true,
          taskType: true,
          promptText: true,
          imageUrl: true,
          hiddenAt: true,
          createdAt: true,
          _count: { select: { submissions: true } },
        },
      }),
    ]);
    const data = rows.map(({ _count, ...r }) => ({ ...r, timesSeen: _count.submissions }));
    return pageOf(data, total, page, take);
  }

  /** A question an admin writes into the bank. Later gradings of the same prompt merge into it. */
  async createQuestion(admin: User, dto: { taskType: TaskType; promptText: string }, image?: Express.Multer.File) {
    const promptText = dto.promptText.trim();
    const promptNorm = normalizePrompt(promptText);
    if (!promptNorm) throw new BadRequestException({ error: 'empty_prompt' });
    const promptHash = createHash('md5').update(promptNorm).digest('hex');
    const existing = await this.prisma.question.findUnique({
      where: { taskType_promptHash: { taskType: dto.taskType, promptHash } },
      select: { id: true },
    });
    if (existing) throw new ConflictException({ error: 'question_exists', id: existing.id });
    const upload = image ? await this.cloudinary.uploadImage(image.buffer, 'idest/questions') : null;
    const question = await this.prisma.question.create({
      data: { taskType: dto.taskType, promptText, promptNorm, promptHash, imageUrl: upload?.secure_url ?? null },
    });
    await this.log(admin, 'admin.question_created', 'question', question.id);
    return question;
  }

  async setQuestionHidden(admin: User, id: string, hidden: boolean) {
    const { count } = await this.prisma.question.updateMany({
      where: { id },
      data: { hiddenAt: hidden ? new Date() : null },
    });
    if (!count) throw new NotFoundException({ error: 'not_found' });
    await this.log(admin, hidden ? 'admin.question_hidden' : 'admin.question_shown', 'question', id);
    return { id, hidden };
  }

  /** Moves every essay from a duplicate onto `intoId` and hides the duplicate. */
  async mergeQuestion(admin: User, id: string, intoId: string) {
    if (id === intoId) throw new BadRequestException({ error: 'same_question' });
    const [from, into] = await Promise.all([
      this.prisma.question.findUnique({ where: { id } }),
      this.prisma.question.findUnique({ where: { id: intoId } }),
    ]);
    if (!from || !into) throw new NotFoundException({ error: 'not_found' });
    if (from.taskType !== into.taskType) throw new BadRequestException({ error: 'task_type_mismatch' });
    const [moved] = await this.prisma.$transaction([
      this.prisma.submission.updateMany({ where: { questionId: id }, data: { questionId: intoId } }),
      this.prisma.question.update({ where: { id }, data: { hiddenAt: from.hiddenAt ?? new Date() } }),
      ...(into.imageUrl || !from.imageUrl
        ? []
        : [this.prisma.question.update({ where: { id: intoId }, data: { imageUrl: from.imageUrl } })]),
    ]);
    await this.log(admin, 'admin.question_merged', 'question', id, { intoId, essaysMoved: moved.count });
    return { id, intoId, essaysMoved: moved.count };
  }

  // --- Moderation ------------------------------------------------------------------------------

  async reports(query: ListReportsDto) {
    const { page, take, skip } = paging(query);
    const where: Prisma.ReportWhereInput = query.status ? { status: query.status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.report.count({ where }),
      this.prisma.report.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        include: { reporter: { select: { id: true, email: true } } },
      }),
    ]);
    const ids = (type: ReportEntity) => rows.filter((r) => r.entityType === type).map((r) => r.entityId);
    const [questions, exams] = await Promise.all([
      this.prisma.question.findMany({
        where: { id: { in: ids(ReportEntity.question) } },
        select: { id: true, promptText: true, hiddenAt: true },
      }),
      this.prisma.exam.findMany({
        where: { id: { in: ids(ReportEntity.exam) } },
        select: { id: true, title: true, closedAt: true, owner: { select: { id: true, email: true } } },
      }),
    ]);
    const data = rows.map(({ clientHash: _c, ...r }) => ({
      ...r,
      question: questions.find((q) => q.id === r.entityId) ?? null,
      exam: exams.find((e) => e.id === r.entityId) ?? null,
    }));
    return pageOf(data, total, page, take);
  }

  async resolveReport(admin: User, id: string, status: Extract<ReportStatus, 'resolved' | 'dismissed'>) {
    const { count } = await this.prisma.report.updateMany({
      where: { id },
      data: { status, resolvedById: admin.id, resolvedAt: new Date() },
    });
    if (!count) throw new NotFoundException({ error: 'not_found' });
    await this.log(admin, `admin.report_${status}`, 'report', id);
    return { id, status };
  }

  async exams(query: SearchPageDto) {
    const { page, take, skip } = paging(query);
    const q = query.q?.trim();
    const where: Prisma.ExamWhereInput = q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { owner: { email: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {};
    const [total, rows] = await Promise.all([
      this.prisma.exam.count({ where }),
      this.prisma.exam.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        select: {
          id: true,
          title: true,
          task1Prompt: true,
          task2Prompt: true,
          durationMinutes: true,
          closedAt: true,
          createdAt: true,
          owner: { select: { id: true, email: true, displayName: true } },
          _count: { select: { attempts: true } },
        },
      }),
    ]);
    const data = rows.map(({ _count, ...e }) => ({ ...e, attemptCount: _count.attempts }));
    return pageOf(data, total, page, take);
  }

  async closeExam(admin: User, id: string) {
    const { count } = await this.prisma.exam.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date() } });
    if (!count) throw new NotFoundException({ error: 'not_found' });
    await this.log(admin, 'admin.exam_closed', 'exam', id);
    return { id, closed: true };
  }

  async graders(query: SearchPageDto) {
    const { page, take, skip } = paging(query);
    const q = query.q?.trim();
    const where: Prisma.GraderWhereInput = q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { owner: { email: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {};
    const [total, rows] = await Promise.all([
      this.prisma.grader.count({ where }),
      this.prisma.grader.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        select: {
          id: true,
          name: true,
          archivedAt: true,
          createdAt: true,
          owner: { select: { id: true, email: true, displayName: true } },
          versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, level: true, brief: true, scaleMax: true } },
        },
      }),
    ]);
    const data = rows.map(({ versions, ...g }) => ({ ...g, latest: versions[0] ?? null }));
    return pageOf(data, total, page, take);
  }

  async archiveGrader(admin: User, id: string) {
    const { count } = await this.prisma.grader.updateMany({ where: { id, archivedAt: null }, data: { archivedAt: new Date() } });
    if (!count) throw new NotFoundException({ error: 'not_found' });
    await this.log(admin, 'admin.grader_archived', 'grader', id);
    return { id, archived: true };
  }

  // --- AI model versions -----------------------------------------------------------------------

  async models() {
    const rows = await this.prisma.aiModelVersion.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { scoringResults: true } } },
    });
    return rows.map(({ _count, ...m }) => ({ ...m, resultCount: _count.scoringResults }));
  }

  /** A label for analysis. Which model scores is still set by the AI service's environment. */
  async setModelStatus(admin: User, id: string, status: ModelStatus) {
    const model = await this.prisma.aiModelVersion.findUnique({ where: { id } });
    if (!model) throw new NotFoundException({ error: 'not_found' });
    await this.prisma.aiModelVersion.update({ where: { id }, data: { status } });
    await this.log(admin, 'admin.model_status_changed', 'ai_model_version', id, { from: model.status, to: status });
    return { id, status };
  }

  // --- Numbers ---------------------------------------------------------------------------------

  async activity(days: number) {
    const since = new Date(Date.now() - days * DAY_MS);
    const [byRole, signups, perDay, activeTeachers, examsTaken, anonymous] = await Promise.all([
      this.prisma.user.groupBy({ by: ['role'], where: { status: UserStatus.active }, _count: { _all: true } }),
      this.prisma.user.groupBy({ by: ['role'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.$queryRaw<{ day: Date; source: SubmissionSource; count: bigint }[]>`
        SELECT date_trunc('day', submitted_at) AS day, source, count(*) AS count
        FROM submissions WHERE submitted_at >= ${since}
        GROUP BY 1, 2 ORDER BY 1`,
      this.prisma.user.count({
        where: {
          role: Role.teacher,
          OR: [
            { ownedSubmissions: { some: { submittedAt: { gte: since } } } },
            { scoreRevisions: { some: { createdAt: { gte: since } } } },
          ],
        },
      }),
      this.prisma.examAttempt.count({ where: { submittedAt: { gte: since } } }),
      this.prisma.submission.count({ where: { source: SubmissionSource.public, ownerId: null, submittedAt: { gte: since } } }),
    ]);
    const days_: Record<string, Record<string, number>> = {};
    for (const r of perDay) {
      const day = r.day.toISOString().slice(0, 10);
      days_[day] = { ...days_[day], [r.source]: Number(r.count) };
    }
    return {
      days,
      usersByRole: Object.fromEntries(byRole.map((r) => [r.role, r._count._all])),
      signupsByRole: Object.fromEntries(signups.map((r) => [r.role, r._count._all])),
      gradingsPerDay: Object.entries(days_).map(([day, bySource]) => ({ day, ...bySource })),
      activeTeachers,
      examsTaken,
      anonymousGradings: anonymous,
    };
  }

  async survey() {
    const rows = await this.prisma.feedbackResponse.findMany({ select: { role: true, answers: true } });
    return surveySummary(rows);
  }

  // --- Audit log -------------------------------------------------------------------------------

  async auditLog(query: AuditQueryDto) {
    const { page, take, skip } = paging(query, 50);
    const where: Prisma.AuditEventWhereInput = {
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.from || query.to
        ? { createdAt: { ...(query.from ? { gte: new Date(query.from) } : {}), ...(query.to ? { lte: new Date(query.to) } : {}) } }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditEvent.count({ where }),
      this.prisma.auditEvent.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        include: { actor: { select: { id: true, email: true } } },
      }),
    ]);
    return pageOf(rows, total, page, take);
  }

  async eventTypes() {
    const rows = await this.prisma.auditEvent.findMany({ distinct: ['eventType'], select: { eventType: true }, orderBy: { eventType: 'asc' } });
    return rows.map((r) => r.eventType);
  }

  // --- Abuse -----------------------------------------------------------------------------------

  /** Anonymous visitors (by IP hash) with the most gradings and transcriptions in the window. */
  async heavyClients(hours: number) {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const rows = await this.prisma.$queryRaw<{ client_hash: string; gradings: bigint; transcriptions: bigint; last_at: Date }[]>`
      SELECT client_hash, sum(g) AS gradings, sum(t) AS transcriptions, max(at) AS last_at FROM (
        SELECT client_hash, 1 AS g, 0 AS t, submitted_at AS at FROM submissions
        WHERE source = 'public' AND owner_id IS NULL AND client_hash IS NOT NULL AND submitted_at >= ${since}
        UNION ALL
        SELECT client_hash, 0, 1, created_at FROM intake_files
        WHERE batch_id IS NULL AND owner_id IS NULL AND client_hash IS NOT NULL AND created_at >= ${since}
      ) calls
      GROUP BY client_hash ORDER BY count(*) DESC LIMIT 20`;
    const blocked = await this.prisma.blockedClient.findMany({
      where: { clientHash: { in: rows.map((r) => r.client_hash) } },
      select: { clientHash: true },
    });
    return rows.map((r) => ({
      clientHash: r.client_hash,
      gradings: Number(r.gradings),
      transcriptions: Number(r.transcriptions),
      lastAt: r.last_at,
      blocked: blocked.some((b) => b.clientHash === r.client_hash),
    }));
  }

  blocks() {
    return this.prisma.blockedClient.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async block(admin: User, clientHash: string, reason?: string) {
    const row = await this.prisma.blockedClient.upsert({
      where: { clientHash },
      create: { clientHash, reason: reason?.trim() || null, createdById: admin.id },
      update: {},
    });
    await this.log(admin, 'admin.client_blocked', 'blocked_client', row.id, { clientHash });
    return row;
  }

  async unblock(admin: User, clientHash: string) {
    const row = await this.prisma.blockedClient.findUnique({ where: { clientHash } });
    if (!row) throw new NotFoundException({ error: 'not_found' });
    await this.prisma.blockedClient.delete({ where: { clientHash } });
    await this.log(admin, 'admin.client_unblocked', 'blocked_client', row.id, { clientHash });
    return { clientHash, blocked: false };
  }

  // --- Banner and switches ---------------------------------------------------------------------

  announcements() {
    return this.prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: 20 });
  }

  /** Starting a banner ends the one running for the same audience. */
  async announce(admin: User, message: string, audience: Audience) {
    const now = new Date();
    const [, created] = await this.prisma.$transaction([
      this.prisma.announcement.updateMany({ where: { endedAt: null, audience }, data: { endedAt: now } }),
      this.prisma.announcement.create({ data: { message: message.trim(), audience, createdById: admin.id } }),
    ]);
    await this.log(admin, 'admin.announcement_started', 'announcement', created.id, { audience });
    return created;
  }

  async endAnnouncement(admin: User, id: string) {
    const { count } = await this.prisma.announcement.updateMany({ where: { id, endedAt: null }, data: { endedAt: new Date() } });
    if (!count) throw new NotFoundException({ error: 'not_found' });
    await this.log(admin, 'admin.announcement_ended', 'announcement', id);
    return { id, ended: true };
  }

  features() {
    return this.platform.features();
  }

  async setFeature(admin: User, key: Feature, enabled: boolean) {
    await this.prisma.featureFlag.upsert({
      where: { key },
      create: { key, enabled, updatedById: admin.id },
      update: { enabled, updatedById: admin.id },
    });
    // audit_events.entity_id is a UUID; the switch name goes in metadata.
    await this.log(admin, 'admin.feature_switched', 'feature_flag', randomUUID(), { key, enabled });
    return this.platform.features();
  }
}
