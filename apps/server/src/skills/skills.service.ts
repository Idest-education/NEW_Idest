import { ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma, Role, ScorerType, SubmissionSource, type User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { RabbitMQService, type SkillsResultMessage } from '../rabbitmq/rabbitmq.service.js';
import { buildProfile, errorSkills, MIN_ESSAYS, onlyAsOftenAsWritten, quoted, type Analysed, type Finding } from './profile.js';
import { ERROR_SKILLS, errorSkillsFor, partsFor } from './taxonomy.js';

/** Essays a profile reads: enough for two windows of five per task type. */
const HISTORY = 30;
/** A new description after this many more essays. */
const DESCRIBE_EVERY = 3;
const MAX_FINDINGS = 40;
/** How long the result page waits for an analysis before giving up. */
const PENDING_MS = 5 * 60 * 1000;

/**
 * What a learner keeps getting wrong and doing well. Read from essays after they are scored;
 * nothing here ever reaches the scoring prompt.
 */
@Injectable()
export class SkillsService implements OnModuleInit {
  private readonly logger = new Logger(SkillsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitMQService,
  ) {}

  async onModuleInit() {
    await this.rabbitmq.consumeSkillsResults(async (message) => {
      try {
        await (message.kind === 'describe' ? this.saveDescription(message) : this.saveAnalysis(message));
      } catch (err) {
        this.logger.error(`Failed to save ${message.kind} result: ${(err as Error).message}`);
      }
    });
  }

  /** Queues the pattern-finding call for a learner's own IELTS essay; other essays are ignored. */
  async enqueue(submissionId: string): Promise<boolean> {
    const s = await this.prisma.submission.findFirst({
      where: {
        id: submissionId,
        source: SubmissionSource.public,
        graderVersionId: null,
        owner: { role: Role.learner },
      },
      select: {
        taskType: true,
        taskPrompt: true,
        taskImageUrl: true,
        essayText: true,
        scoringResults: {
          where: { scorerType: ScorerType.ai, status: 'completed' },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { scores: true },
        },
      },
    });
    if (!s?.scoringResults.length) return false;
    return this.rabbitmq.publishSkillsJob({
      kind: 'analyse',
      submissionId,
      taskType: s.taskType,
      taskPrompt: s.taskPrompt,
      essayText: s.essayText,
      scores: s.scoringResults[0].scores,
      parts: partsFor(s.taskType, Boolean(s.taskImageUrl)),
      errorSkills: errorSkillsFor(s.taskType, Boolean(s.taskImageUrl)),
    });
  }

  private async modelVersionId(d: NonNullable<SkillsResultMessage['modelDescriptor']>) {
    const row = await this.prisma.aiModelVersion.upsert({
      where: { modelName_modelVersion: { modelName: d.modelName, modelVersion: d.modelVersion } },
      create: { ...d, configuration: d.configuration as Prisma.InputJsonValue },
      update: {},
    });
    return row.id;
  }

  async saveAnalysis(message: SkillsResultMessage): Promise<void> {
    const s = await this.prisma.submission.findUnique({
      where: { id: message.submissionId },
      select: { essayText: true, taskType: true, taskImageUrl: true, ownerId: true },
    });
    if (!s?.ownerId) return;

    // The model is not trusted: unknown keys, out-of-range scores and invented quotes are dropped.
    const parts = new Set(partsFor(s.taskType, Boolean(s.taskImageUrl)).map((p) => p.key));
    const skills = new Set(errorSkillsFor(s.taskType, Boolean(s.taskImageUrl)).map((e) => e.key));
    const ratings: Analysed['ratings'] = {};
    for (const r of message.ratings ?? []) {
      if (!parts.has(r.part) || !Number.isInteger(r.score) || r.score < 1 || r.score > 5) continue;
      ratings[r.part] = quoted(s.essayText, r.quote) ? { score: r.score, quote: r.quote } : { score: r.score };
    }
    const real = (message.errors ?? []).filter((e) => skills.has(e.skill) && quoted(s.essayText, e.quote));
    const errors: Finding[] = onlyAsOftenAsWritten(s.essayText, real)
      .slice(0, MAX_FINDINGS)
      .map(({ skill, quote, hint, fix }) => ({ skill, quote, hint: String(hint ?? ''), fix: String(fix ?? '') }));

    const ok = message.status === 'completed' && message.modelDescriptor && Object.keys(ratings).length > 0;
    await this.prisma.skillAnalysis.create({
      data: {
        submissionId: message.submissionId!,
        modelVersionId: message.modelDescriptor ? await this.modelVersionId(message.modelDescriptor) : null,
        status: ok ? 'completed' : 'failed',
        ratings: (ok ? ratings : {}) as Prisma.InputJsonValue,
        errors: (ok ? errors : []) as unknown as Prisma.InputJsonValue,
      },
    });
    if (ok) await this.maybeDescribe(s.ownerId);
  }

  /** Newest first, each essay with its latest completed analysis. */
  private async history(ownerId: string, until?: Date): Promise<Analysed[]> {
    const rows = await this.prisma.submission.findMany({
      where: {
        ownerId,
        source: SubmissionSource.public,
        skillAnalyses: { some: { status: 'completed' } },
        ...(until ? { submittedAt: { lte: until } } : {}),
      },
      orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
      take: HISTORY,
      select: {
        id: true,
        wordCount: true,
        skillAnalyses: {
          where: { status: 'completed' },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { ratings: true, errors: true },
        },
      },
    });
    return rows.map((r) => ({
      submissionId: r.id,
      wordCount: r.wordCount,
      ratings: r.skillAnalyses[0].ratings as unknown as Analysed['ratings'],
      errors: r.skillAnalyses[0].errors as unknown as Finding[],
    }));
  }

  private async maybeDescribe(ownerId: string): Promise<void> {
    const essays = await this.history(ownerId);
    if (essays.length < MIN_ESSAYS) return;
    const last = await this.prisma.learnerProfile.findFirst({ where: { ownerId }, orderBy: { createdAt: 'desc' } });
    const seen = new Set(last?.submissionIds);
    // Every third new essay only, so essays still in the queue do not each ask for the same description.
    const fresh = essays.filter((e) => !seen.has(e.submissionId)).length;
    if (fresh === 0 || fresh % DESCRIBE_EVERY !== 0) return;

    const profile = buildProfile(essays);
    const facts = [
      // Words, not numbers, so the description cannot read the ratings out as if they were bands.
      ...Object.entries(profile.parts).map(([part, r]) => `${part}: ${r.now >= 4 ? 'strong' : r.now >= 3 ? 'fair' : 'weak'}`),
      ...profile.errors.map((e) => `${e.skill}: in ${e.essays} of ${e.window} essays (${e.status ?? 'occasional'})`),
      ...profile.fixed.map((f) => `${f.skill}: fixed, not in the last ${f.cleanFor} essays`),
    ];
    const quotes = [
      ...profile.errors.flatMap((e) => e.examples.map((x) => x.quote)),
      ...essays.slice(0, DESCRIBE_EVERY).flatMap((e) => Object.values(e.ratings).flatMap((r) => r.quote ?? [])),
    ];
    await this.rabbitmq.publishSkillsJob({
      kind: 'describe',
      ownerId,
      submissionIds: essays.map((e) => e.submissionId),
      facts,
      quotes: [...new Set(quotes)].slice(0, 30),
    });
  }

  async saveDescription(message: SkillsResultMessage): Promise<void> {
    const d = message.description;
    if (message.status !== 'completed' || !d?.en || !d.vi || !message.modelDescriptor || !message.ownerId) return;
    await this.prisma.learnerProfile.create({
      data: {
        ownerId: message.ownerId,
        modelVersionId: await this.modelVersionId(message.modelDescriptor),
        description: { en: d.en, vi: d.vi },
        submissionIds: message.submissionIds ?? [],
      },
    });
  }

  /** The signed-in learner's own profile. */
  async profile(user: User) {
    const [essays, last] = await Promise.all([
      this.history(user.id),
      this.prisma.learnerProfile.findFirst({ where: { ownerId: user.id }, orderBy: { createdAt: 'desc' } }),
    ]);
    return { ...buildProfile(essays), description: (last?.description as { en: string; vi: string } | undefined) ?? null };
  }

  /** Weak areas worth mentioning to the tutor chat, most frequent first. */
  async weakAreas(ownerId: string): Promise<string[]> {
    const { errors } = buildProfile(await this.history(ownerId));
    return errors
      .filter((e) => e.status === 'work_on')
      .slice(0, 3)
      .map((e) => ERROR_SKILLS.find((k) => k.key === e.skill)!.description);
  }

  /** The "for you" note under one graded essay, as the learner stood when they wrote it. */
  async note(user: User, id: string) {
    const s = await this.prisma.submission.findFirst({
      where: { id, source: SubmissionSource.public },
      select: { ownerId: true, submittedAt: true, skillAnalyses: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!s) throw new NotFoundException({ error: 'not_found' });
    if (s.ownerId !== user.id) throw new ForbiddenException({ error: 'not_owner' });
    const none = { status: 'none' as const };
    const latest = s.skillAnalyses[0];
    if (!latest) {
      return Date.now() - s.submittedAt.getTime() < PENDING_MS ? { status: 'pending' as const } : none;
    }
    if (latest.status !== 'completed') return none;

    const essays = await this.history(user.id, s.submittedAt);
    const here = essays.find((e) => e.submissionId === id);
    if (essays.length < MIN_ESSAYS || !here) return none;
    const all = errorSkills(essays);
    const top = all.find((e) => e.status === 'work_on' && here.errors.some((x) => x.skill === e.skill));
    const good = all.find((e) => e.status === 'not_seen');
    if (!top && !good) return none;
    return {
      status: 'ready' as const,
      skill: top?.skill ?? null,
      essays: top?.essays ?? 0,
      window: top?.window ?? 0,
      fixes: top ? here.errors.filter((e) => e.skill === top.skill).slice(0, 3) : [],
      good: good?.skill ?? null,
    };
  }
}
