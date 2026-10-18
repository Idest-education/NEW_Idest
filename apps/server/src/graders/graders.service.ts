import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { GraderDraftStatus, Prisma, Role, type User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { RabbitMQService, type GraderResultMessage } from '../rabbitmq/rabbitmq.service.js';
import { SLOTS, type AnswerGraderDraftDto, type CreateGraderDraftDto, type SaveGraderDto } from './dto/grader.dto.js';

export interface GraderCriterion {
  key: (typeof SLOTS)[number];
  name: string;
  description: string;
}

/** What a result, review or export shows about the grader that scored it. */
export const GRADER_LABEL = {
  select: { scaleMax: true, criteria: true, version: true, grader: { select: { name: true } } },
} satisfies { select: Prisma.GraderVersionSelect };

export type GraderLabel = { name: string; version: number; scaleMax: number; criteria: { key: string; name: string }[] };

/** Criterion names and scale for display; null for IELTS, whose labels the client already knows. */
export function graderLabel(v: Prisma.GraderVersionGetPayload<typeof GRADER_LABEL> | null | undefined): GraderLabel | null {
  if (!v) return null;
  return {
    name: v.grader.name,
    version: v.version,
    scaleMax: v.scaleMax,
    criteria: (v.criteria as unknown as GraderCriterion[]).map(({ key, name }) => ({ key, name })),
  };
}

/** Teacher-made graders: drafted by the AI from plain words, reviewed, then saved as append-only versions. */
@Injectable()
export class GradersService implements OnModuleInit {
  private readonly logger = new Logger(GradersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitMQService,
  ) {}

  async onModuleInit() {
    await this.rabbitmq.consumeGraderResults(async (message) => {
      try {
        await this.handleResult(message);
      } catch (err) {
        this.logger.error(`Failed to store grader draft ${message.draftId}: ${(err as Error).message}`);
      }
    });
  }

  async handleResult(message: GraderResultMessage) {
    const draft = await this.prisma.graderDraft.findUnique({ where: { id: message.draftId } });
    // Late or repeated replies never overwrite a draft that already moved on.
    if (!draft || draft.status !== GraderDraftStatus.pending) return;
    const data: Prisma.GraderDraftUpdateInput =
      message.status === 'questions' && draft.round === 1 && message.questions?.length
        ? { status: GraderDraftStatus.questions, questions: message.questions.slice(0, 4) }
        : message.status === 'ready' && message.grader && validCriteria(message.grader.criteria)
          ? { status: GraderDraftStatus.ready, result: message.grader as unknown as Prisma.InputJsonValue }
          : { status: GraderDraftStatus.failed, error: message.error ?? `unexpected ${message.status} reply` };
    await this.prisma.graderDraft.updateMany({ where: { id: draft.id, status: GraderDraftStatus.pending }, data });
  }

  /** Graders the teacher can pick, newest first, with their latest version. */
  async list(user: User) {
    const graders = await this.prisma.grader.findMany({
      where: { ownerId: user.id, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    return graders.map(({ versions: [latest], ...g }) => ({ ...g, latest }));
  }

  async get(user: User, id: string) {
    const grader = await this.owned(user, id);
    const versions = await this.prisma.graderVersion.findMany({
      where: { graderId: id },
      orderBy: { version: 'desc' },
    });
    return { ...grader, latest: versions[0], versions: versions.map(({ id: vid, version, createdAt }) => ({ id: vid, version, createdAt })) };
  }

  async archive(user: User, id: string) {
    await this.owned(user, id);
    await this.prisma.grader.update({ where: { id }, data: { archivedAt: new Date() } });
    return { id, archived: true };
  }

  /** The version a new grading uses: the grader's latest. Throws for someone else's or an archived grader. */
  async latestVersionId(user: User | null, graderId: string): Promise<string> {
    if (!user || (user.role !== Role.teacher && user.role !== Role.admin)) {
      throw new ForbiddenException({ error: 'custom_graders_are_for_teachers' });
    }
    const v = await this.prisma.graderVersion.findFirst({
      where: { graderId, grader: { ownerId: user.id, archivedAt: null } },
      orderBy: { version: 'desc' },
      select: { id: true },
    });
    if (!v) throw new BadRequestException({ error: 'invalid_grader' });
    return v.id;
  }

  async createDraft(user: User, dto: CreateGraderDraftDto) {
    if (dto.graderId) await this.owned(user, dto.graderId);
    const draft = await this.prisma.graderDraft.create({
      data: {
        ownerId: user.id,
        graderId: dto.graderId ?? null,
        name: dto.name.trim(),
        level: dto.level.trim(),
        scaleMax: dto.scaleMax,
        brief: dto.brief.trim(),
      },
    });
    return this.send(draft, null);
  }

  async getDraft(user: User, id: string) {
    const draft = await this.prisma.graderDraft.findFirst({ where: { id, ownerId: user.id } });
    if (!draft) throw new NotFoundException({ error: 'not_found' });
    return draft;
  }

  /** The teacher's answers to the one question round; the AI must then produce a grader. */
  async answer(user: User, id: string, dto: AnswerGraderDraftDto) {
    const draft = await this.getDraft(user, id);
    const questions = (draft.questions as string[] | null) ?? [];
    if (draft.status !== GraderDraftStatus.questions || draft.round !== 1) {
      throw new ConflictException({ error: 'no_questions_open' });
    }
    if (dto.answers.length !== questions.length) throw new BadRequestException({ error: 'answer_every_question' });
    const answers = questions.map((question, i) => ({ question, answer: dto.answers[i].trim() }));
    const updated = await this.prisma.graderDraft.update({
      where: { id },
      data: { round: 2, status: GraderDraftStatus.pending, answers },
    });
    return this.send(updated, answers);
  }

  /** Saves a ready draft as a new grader, or as the next version of the grader it edits. */
  async save(user: User, id: string, dto: SaveGraderDto) {
    const draft = await this.getDraft(user, id);
    if (draft.status !== GraderDraftStatus.ready) throw new ConflictException({ error: 'draft_not_ready' });
    if (!validCriteria(dto.criteria)) throw new BadRequestException({ error: 'one_criterion_per_slot' });
    const criteria = SLOTS.map((key) => {
      const c = dto.criteria.find((x) => x.key === key)!;
      return { key, name: c.name.trim(), description: c.description.trim() };
    });
    const clarifications = (draft.answers as Prisma.JsonArray | null) ?? [];

    return this.prisma.$transaction(async (tx) => {
      const grader = draft.graderId
        ? await tx.grader.findUniqueOrThrow({ where: { id: draft.graderId } })
        : await tx.grader.create({ data: { ownerId: user.id, name: draft.name } });
      if (draft.graderId && grader.name !== draft.name) {
        await tx.grader.update({ where: { id: grader.id }, data: { name: draft.name } });
      }
      const last = await tx.graderVersion.findFirst({
        where: { graderId: grader.id },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const version = await tx.graderVersion.create({
        data: {
          graderId: grader.id,
          version: (last?.version ?? 0) + 1,
          level: draft.level,
          scaleMax: draft.scaleMax,
          brief: draft.brief,
          clarifications,
          systemPrompt: dto.systemPrompt.trim(),
          criteria,
        },
      });
      await tx.graderDraft.delete({ where: { id: draft.id } });
      await tx.auditEvent.create({
        data: {
          actorId: user.id,
          eventType: 'grader.version_saved',
          entityType: 'grader',
          entityId: grader.id,
          metadata: { versionId: version.id, version: version.version },
        },
      });
      return { ...grader, name: draft.name, latest: version };
    });
  }

  private async owned(user: User, id: string) {
    const grader = await this.prisma.grader.findFirst({ where: { id, ownerId: user.id, archivedAt: null } });
    if (!grader) throw new NotFoundException({ error: 'not_found' });
    return grader;
  }

  private async send(
    draft: { id: string; name: string; level: string; scaleMax: number; brief: string },
    answers: { question: string; answer: string }[] | null,
  ) {
    const ok = await this.rabbitmq.publishGraderJob({
      draftId: draft.id,
      name: draft.name,
      level: draft.level,
      scaleMax: draft.scaleMax,
      brief: draft.brief,
      answers,
      final: answers !== null,
    });
    if (ok) return this.prisma.graderDraft.findUniqueOrThrow({ where: { id: draft.id } });
    return this.prisma.graderDraft.update({
      where: { id: draft.id },
      data: { status: GraderDraftStatus.failed, error: 'queue_unavailable' },
    });
  }
}

function validCriteria(criteria: { key: string }[] | undefined): boolean {
  return !!criteria && criteria.length === SLOTS.length && SLOTS.every((k) => criteria.some((c) => c.key === k));
}
