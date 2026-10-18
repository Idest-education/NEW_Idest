// One-off: puts every existing submission's prompt into the question bank.
// Safe to re-run; it only touches submissions not yet linked.
// Run: pnpm tsx prisma/backfill-questions.ts
import { PrismaClient } from '@prisma/client';
import { attachQuestion } from '../src/questions/question-bank.js';

async function main() {
  const prisma = new PrismaClient();
  let done = 0;
  let cursor: string | undefined;
  for (;;) {
    const page = await prisma.submission.findMany({
      where: { questionId: null },
      // Oldest first, so each question keeps the wording it was first seen with.
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      take: 200,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, taskType: true, taskPrompt: true, taskImageUrl: true },
    });
    if (page.length === 0) break;
    for (const sub of page) if (await attachQuestion(prisma, sub)) done++;
    cursor = page[page.length - 1].id;
  }
  console.log(`Linked ${done} submissions; bank now has ${await prisma.question.count()} questions.`);
  await prisma.$disconnect();
}

void main();
