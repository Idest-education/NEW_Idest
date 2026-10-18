import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { PrismaClient, TaskType } from '@prisma/client';

// Instructions printed under almost every IELTS prompt. Left in, they make every
// Task 2 look alike and hide real differences in topic.
const BOILERPLATE = [
  /you should spend about \d+ minutes on this task\.?/gi,
  /write about the following topic:?/gi,
  /write at least \d+ words\.?/gi,
  /give reasons for your answer and include any relevant examples from your own knowledge or experience\.?/gi,
  /summari[sz]e the information by selecting and reporting the main features,? and make comparisons where relevant\.?/gi,
];

/** Lowercase, boilerplate removed, punctuation and runs of whitespace collapsed to one space. */
export function normalizePrompt(prompt: string): string {
  let s = prompt.toLowerCase();
  for (const re of BOILERPLATE) s = s.replace(re, ' ');
  return s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/**
 * Trigram similarity at or above this merges two prompts. Measured on sample prompts:
 * rewordings of one question scored 0.80–1.00, different questions 0.37–0.70.
 * shortcut: Task 1 prompts that differ only in years or places can still merge; add the chart to the comparison if that shows up.
 */
export const SIMILAR = 0.75;

const logger = new Logger('QuestionBank');

type Db = Pick<PrismaClient, '$queryRaw' | 'question' | 'submission'>;

/**
 * Links a stored submission to its question-bank entry, creating the entry when no
 * near-duplicate exists. Runs after the essay is committed and never throws: the bank
 * must not block or fail a grading.
 */
export async function attachQuestion(
  db: Db,
  sub: { id: string; taskType: TaskType; taskPrompt: string; taskImageUrl: string | null },
): Promise<string | null> {
  try {
    const norm = normalizePrompt(sub.taskPrompt);
    if (!norm) return null;
    const hash = createHash('md5').update(norm).digest('hex');
    // `%` uses the trigram index to find candidates; the similarity check applies the real threshold.
    const [match] = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM questions
      WHERE task_type = ${sub.taskType}::"TaskType" AND prompt_norm % ${norm} AND similarity(prompt_norm, ${norm}) >= ${SIMILAR}
      ORDER BY similarity(prompt_norm, ${norm}) DESC
      LIMIT 1`;
    const question = match
      ? await db.question.findUniqueOrThrow({ where: { id: match.id }, select: { id: true, imageUrl: true } })
      : await db.question.upsert({
          where: { taskType_promptHash: { taskType: sub.taskType, promptHash: hash } },
          create: {
            taskType: sub.taskType,
            promptText: sub.taskPrompt.trim(),
            promptNorm: norm,
            promptHash: hash,
            imageUrl: sub.taskImageUrl,
          },
          update: {},
          select: { id: true, imageUrl: true },
        });
    // Keep the first chart; fill one in if the entry had none.
    if (!question.imageUrl && sub.taskImageUrl) {
      await db.question.update({ where: { id: question.id }, data: { imageUrl: sub.taskImageUrl } });
    }
    await db.submission.update({ where: { id: sub.id }, data: { questionId: question.id } });
    return question.id;
  } catch (err) {
    logger.error(`Question bank attach failed for submission ${sub.id}`, err as Error);
    return null;
  }
}
