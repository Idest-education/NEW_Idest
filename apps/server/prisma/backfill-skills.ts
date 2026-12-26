// Queues the skills analysis for learner essays graded before it existed, newest first.
// Costs one AI call per essay, so --limit is required. The API and ai-service must be running.
// Run: pnpm tsx prisma/backfill-skills.ts --limit 20 [--owner <user id>]
import amqp from 'amqplib';
import { PrismaClient, Role, ScorerType, SubmissionSource } from '@prisma/client';
import { errorSkillsFor, partsFor } from '../src/skills/taxonomy.js';

async function main() {
  const limit = Number(process.argv[process.argv.indexOf('--limit') + 1]);
  if (!process.argv.includes('--limit') || !Number.isInteger(limit) || limit < 1) {
    throw new Error('Pass --limit N, the most essays to analyse.');
  }
  const ownerId = process.argv.includes('--owner') ? process.argv[process.argv.indexOf('--owner') + 1] : undefined;
  const prisma = new PrismaClient();
  const essays = await prisma.submission.findMany({
    where: {
      source: SubmissionSource.public,
      graderVersionId: null,
      ownerId,
      owner: { role: Role.learner },
      scoringResults: { some: { scorerType: ScorerType.ai, status: 'completed' } },
      skillAnalyses: { none: { status: 'completed' } },
    },
    orderBy: { submittedAt: 'desc' },
    take: limit,
    select: {
      id: true,
      taskType: true,
      taskPrompt: true,
      taskImageUrl: true,
      essayText: true,
      scoringResults: { where: { scorerType: ScorerType.ai, status: 'completed' }, take: 1, select: { scores: true } },
    },
  });
  const connection = await amqp.connect(process.env.RABBITMQ_URL ?? 'amqp://localhost:5672');
  const channel = await connection.createConfirmChannel();
  await channel.assertQueue('ai_skills_queue', { durable: true });
  for (const e of essays) {
    const job = {
      kind: 'analyse',
      submissionId: e.id,
      taskType: e.taskType,
      taskPrompt: e.taskPrompt,
      essayText: e.essayText,
      scores: e.scoringResults[0].scores,
      parts: partsFor(e.taskType, Boolean(e.taskImageUrl)),
      errorSkills: errorSkillsFor(e.taskType, Boolean(e.taskImageUrl)),
    };
    channel.sendToQueue('ai_skills_queue', Buffer.from(JSON.stringify(job)), { persistent: true });
  }
  await channel.waitForConfirms();
  await connection.close();
  await prisma.$disconnect();
  console.log(`Queued ${essays.length} essays.`);
}

void main();
