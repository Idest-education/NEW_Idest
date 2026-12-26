import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import amqp, { type ChannelModel, type Channel } from 'amqplib';
import type { Submission } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ScoringJobPayload {
  submissionId: string;
  /** Null for public and batch submissions, which have no assignment or student. */
  assignmentId: string | null;
  studentId: string | null;
  /** Set for batch submissions: the worker grades a whole batch with one model. */
  batchId: string | null;
  attemptNumber: number | null;
  taskPrompt: string;
  taskType: string;
  taskImageUrl?: string | null;
  essayText: string;
  wordCount: number;
  submittedAt: string;
  /** Custom grader version; publishScoringJob turns it into `grader`. Null means IELTS. */
  graderVersionId: string | null;
  grader?: ScoringGrader;
}

/** What the scoring worker needs of a custom grader. */
export interface ScoringGrader {
  versionId: string;
  name: string;
  scaleMax: number;
  systemPrompt: string;
  criteria: { key: string; name: string; description: string }[];
}

/** The queue payload for a submission, read from its own task snapshot. */
export function scoringJobFor(
  s: Pick<
    Submission,
    | 'id'
    | 'assignmentId'
    | 'studentId'
    | 'batchId'
    | 'attemptNumber'
    | 'taskPrompt'
    | 'taskType'
    | 'taskImageUrl'
    | 'essayText'
    | 'wordCount'
    | 'submittedAt'
    | 'graderVersionId'
  >,
): ScoringJobPayload {
  return {
    submissionId: s.id,
    assignmentId: s.assignmentId,
    studentId: s.studentId,
    batchId: s.batchId,
    attemptNumber: s.attemptNumber,
    taskPrompt: s.taskPrompt,
    taskType: s.taskType,
    taskImageUrl: s.taskImageUrl,
    essayText: s.essayText,
    wordCount: s.wordCount,
    submittedAt: s.submittedAt.toISOString(),
    graderVersionId: s.graderVersionId,
  };
}

export type IntakeKindName = 'image' | 'pdf' | 'doc' | 'docx' | 'xls' | 'xlsx' | 'csv';

export interface ExtractionJobPayload {
  fileId: string;
  kind: IntakeKindName;
  fileName: string;
  /** The uploaded bytes, base64, one entry per page for multi-photo uploads. */
  files: { data: string; mime: string }[];
}

export interface ExtractedEssay {
  essayText: string;
  studentLabel: string | null;
  taskType: 'task_1' | 'task_2' | null;
  taskPrompt: string | null;
  ref: Record<string, unknown>;
}

export interface ExtractionResultMessage {
  fileId: string;
  status: 'extracted' | 'failed';
  essays: ExtractedEssay[];
  mapping: Record<string, unknown> | null;
  headers: string[];
  error: string | null;
  extractor?: string;
}

export interface ChatJobPayload {
  turnId: string;
  taskType: string;
  taskPrompt: string;
  essayText: string;
  wordCount: number;
  /** The assessment the candidate is asking about. */
  result: { by: 'ai' | 'teacher'; scores: unknown; feedback: unknown };
  /** Earlier answered turns on the same essay, oldest first. */
  history: { question: string; answer: string }[];
  question: string;
  /** A signed-in learner's recurring weak areas, so the tutor can point at them. */
  focus?: string[];
}

/** Learner skills work: read one essay for patterns, or describe how a learner writes. */
export type SkillsJobPayload =
  | {
      kind: 'analyse';
      submissionId: string;
      taskType: string;
      taskPrompt: string;
      essayText: string;
      scores: unknown;
      parts: { key: string; question: string }[];
      errorSkills: { key: string; description: string }[];
    }
  | {
      kind: 'describe';
      ownerId: string;
      submissionIds: string[];
      facts: string[];
      quotes: string[];
    };

export interface SkillsResultMessage {
  kind: 'analyse' | 'describe';
  status: 'completed' | 'failed';
  submissionId?: string;
  ownerId?: string;
  submissionIds?: string[];
  ratings?: { part: string; score: number; quote?: string }[];
  errors?: { skill: string; quote: string; hint: string; fix: string }[];
  description?: { en: string; vi: string };
  modelDescriptor?: {
    modelName: string;
    modelVersion: string;
    provider: string;
    taskType: string;
    configuration: Record<string, unknown>;
  };
  error?: string;
}

export interface GraderJobPayload {
  draftId: string;
  name: string;
  level: string;
  scaleMax: number;
  brief: string;
  /** The teacher's answers to the first round's questions; set on the final round. */
  answers: { question: string; answer: string }[] | null;
  /** True on the answered round: the AI must produce a grader and may not ask again. */
  final: boolean;
}

export interface GraderResultMessage {
  draftId: string;
  status: 'questions' | 'ready' | 'failed';
  questions?: string[];
  grader?: { systemPrompt: string; criteria: { key: string; name: string; description: string }[] };
  error?: string;
}

export interface ChatResultMessage {
  turnId: string;
  status: 'answered' | 'failed';
  answer: string | null;
  error: string | null;
}

/**
 * Strips the password from a broker URL before it reaches a log.
 *
 * RABBITMQ_URL carries credentials in userinfo. Logging it verbatim writes a
 * live secret into stdout, which on a hosted runtime is retained and readable
 * by anyone with log access.
 */
export function redactAmqpUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (!parsed.password) return url;
    parsed.password = '***';
    return decodeURIComponent(parsed.toString()).replace(/\/$/, '');
  } catch {
    return '<redacted>';
  }
}

@Injectable()
export class RabbitMQService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMQService.name);
  private connection: ChannelModel | null = null;
  private channel: Channel | null = null;
  private isConnected = false;

  private readonly queueName = 'ai_scoring_queue';
  private readonly resultQueueName = 'ai_scoring_results_queue';
  private readonly extractionQueueName = 'ai_extraction_queue';
  private readonly extractionResultQueueName = 'ai_extraction_results_queue';
  private readonly chatQueueName = 'ai_chat_queue';
  private readonly chatResultQueueName = 'ai_chat_results_queue';
  private readonly graderQueueName = 'ai_grader_queue';
  private readonly graderResultQueueName = 'ai_grader_results_queue';
  private readonly skillsQueueName = 'ai_skills_queue';
  private readonly skillsResultQueueName = 'ai_skills_results_queue';

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit() {
    const url = this.configService.get<string>('RABBITMQ_URL', 'amqp://localhost:5672');
    try {
      const conn = await amqp.connect(url);
      this.connection = conn;
      // amqplib emits 'error' on the connection when the socket drops — a
      // broker restart, an idle timeout, a network blip. An EventEmitter with
      // no 'error' listener throws, which kills the whole API process, so a
      // scoring broker hiccup would take grading down with it. Scoring is
      // asynchronous by design and must never block or break user requests.
      conn.on('error', (err: Error) => this.handleBrokerLoss('connection error', err));
      conn.on('close', () => this.handleBrokerLoss('connection closed'));

      const ch = await conn.createChannel();
      this.channel = ch;
      ch.on('error', (err: Error) => this.handleBrokerLoss('channel error', err));
      ch.on('close', () => this.handleBrokerLoss('channel closed'));

      await ch.assertQueue(this.queueName, { durable: true });
      await ch.assertQueue(this.resultQueueName, { durable: true });
      await ch.assertQueue(this.extractionQueueName, { durable: true });
      await ch.assertQueue(this.extractionResultQueueName, { durable: true });
      await ch.assertQueue(this.chatQueueName, { durable: true });
      await ch.assertQueue(this.chatResultQueueName, { durable: true });
      await ch.assertQueue(this.graderQueueName, { durable: true });
      await ch.assertQueue(this.graderResultQueueName, { durable: true });
      await ch.assertQueue(this.skillsQueueName, { durable: true });
      await ch.assertQueue(this.skillsResultQueueName, { durable: true });
      this.isConnected = true;
      this.logger.log(`Connected to RabbitMQ at ${redactAmqpUrl(url)}`);
    } catch (err) {
      this.logger.warn(`RabbitMQ connection unavailable (${(err as Error).message}). Operating with local queue mode.`);
      this.isConnected = false;
    }
  }

  /**
   * Records that the broker is gone without letting the event reach Node's
   * default 'error' handling. Submissions then stay in `submitted` and are
   * retryable, which is the documented degraded mode, rather than being lost
   * to a process crash.
   */
  private handleBrokerLoss(reason: string, err?: Error): void {
    if (this.isConnected) {
      this.logger.warn(
        `RabbitMQ ${reason}${err ? `: ${err.message}` : ''}. Operating with local queue mode.`,
      );
    }
    this.isConnected = false;
    this.channel = null;
  }

  async onModuleDestroy() {
    try {
      await this.channel?.close();
      await this.connection?.close();
    } catch {
      // Ignore cleanup errors
    }
  }

  async publishScoringJob(payload: ScoringJobPayload): Promise<boolean> {
    if (payload.graderVersionId) {
      // Every caller builds jobs from a submission row; the grader is read here, in one place.
      const v = await this.prisma.graderVersion.findUnique({
        where: { id: payload.graderVersionId },
        include: { grader: { select: { name: true } } },
      });
      // A job without its grader would be scored as IELTS and filed under the wrong grader (rule 6).
      if (!v) return false;
      payload = {
        ...payload,
        grader: {
          versionId: v.id,
          name: v.grader.name,
          scaleMax: v.scaleMax,
          systemPrompt: v.systemPrompt,
          criteria: v.criteria as unknown as ScoringGrader['criteria'],
        },
      };
    }
    return this.publish(this.queueName, payload, `scoring job for submission ${payload.submissionId}`);
  }

  async publishGraderJob(payload: GraderJobPayload): Promise<boolean> {
    return this.publish(this.graderQueueName, payload, `grader draft ${payload.draftId}`);
  }

  async consumeGraderResults(handler: (message: GraderResultMessage) => Promise<void>) {
    await this.consume(this.graderResultQueueName, handler);
  }

  async publishExtractionJob(payload: ExtractionJobPayload): Promise<boolean> {
    return this.publish(this.extractionQueueName, payload, `extraction job for file ${payload.fileId}`);
  }

  async publishChatJob(payload: ChatJobPayload): Promise<boolean> {
    return this.publish(this.chatQueueName, payload, `chat job for turn ${payload.turnId}`);
  }

  async publishSkillsJob(payload: SkillsJobPayload): Promise<boolean> {
    const label = payload.kind === 'analyse' ? `skills of submission ${payload.submissionId}` : `profile of ${payload.ownerId}`;
    return this.publish(this.skillsQueueName, payload, label);
  }

  async consumeSkillsResults(handler: (message: SkillsResultMessage) => Promise<void>) {
    await this.consume(this.skillsResultQueueName, handler);
  }

  async consumeScoringResults(handler: (message: any) => Promise<void>) {
    await this.consume(this.resultQueueName, handler);
  }

  async consumeExtractionResults(handler: (message: ExtractionResultMessage) => Promise<void>) {
    await this.consume(this.extractionResultQueueName, handler);
  }

  async consumeChatResults(handler: (message: ChatResultMessage) => Promise<void>) {
    await this.consume(this.chatResultQueueName, handler);
  }

  private async publish(queue: string, payload: unknown, label: string): Promise<boolean> {
    if (!this.isConnected || !this.channel) {
      this.logger.warn(`RabbitMQ is unavailable; ${label} held for retry.`);
      return false;
    }
    try {
      const ok = this.channel.sendToQueue(queue, Buffer.from(JSON.stringify(payload)), { persistent: true });
      this.logger.log(`Published ${label} to ${queue}`);
      return ok;
    } catch (err) {
      this.logger.error(`Failed to publish ${label} to RabbitMQ: ${(err as Error).message}`);
      return false;
    }
  }

  private async consume(queue: string, handler: (message: any) => Promise<void>) {
    if (!this.isConnected || !this.channel) return;
    const ch = this.channel;
    await ch.consume(queue, async (msg) => {
      if (msg) {
        try {
          const content = JSON.parse(msg.content.toString());
          await handler(content);
          ch.ack(msg);
        } catch (err) {
          this.logger.error(`Error processing ${queue} message: ${(err as Error).message}`);
          ch.nack(msg, false, false);
        }
      }
    });
  }

  isBrokerConnected(): boolean {
    return this.isConnected;
  }
}
