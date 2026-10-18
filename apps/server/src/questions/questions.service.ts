import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TaskType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

const PUBLIC_FIELDS = {
  id: true,
  taskType: true,
  promptText: true,
  imageUrl: true,
  createdAt: true,
  _count: { select: { submissions: true } },
} satisfies Prisma.QuestionSelect;

type Row = Prisma.QuestionGetPayload<{ select: typeof PUBLIC_FIELDS }>;
const toQuestion = ({ _count, ...q }: Row) => ({ ...q, timesSeen: _count.submissions });

/** The public question bank: every prompt ever graded, near-duplicates merged. */
@Injectable()
export class QuestionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(opts: { taskType?: TaskType; q?: string; sort?: 'popular' | 'new'; page?: number; limit?: number }) {
    const page = opts.page ?? 1;
    const take = Math.min(opts.limit ?? 20, 100);
    const where: Prisma.QuestionWhereInput = {
      hiddenAt: null,
      ...(opts.taskType ? { taskType: opts.taskType } : {}),
      ...(opts.q?.trim() ? { promptText: { contains: opts.q.trim(), mode: 'insensitive' } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.question.count({ where }),
      this.prisma.question.findMany({
        where,
        // Popular: most-answered first, the questions people actually meet.
        orderBy:
          opts.sort === 'new'
            ? [{ createdAt: 'desc' }, { id: 'asc' }]
            : [{ submissions: { _count: 'desc' } }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * take,
        take,
        select: PUBLIC_FIELDS,
      }),
    ]);
    return {
      data: rows.map(toQuestion),
      total,
      page,
      limit: take,
      totalPages: Math.max(1, Math.ceil(total / take)),
    };
  }

  async get(id: string) {
    const row = await this.prisma.question.findFirst({ where: { id, hiddenAt: null }, select: PUBLIC_FIELDS });
    if (!row) throw new NotFoundException({ error: 'not_found' });
    return toQuestion(row);
  }

  async setHidden(id: string, hidden: boolean) {
    const { count } = await this.prisma.question.updateMany({
      where: { id },
      data: { hiddenAt: hidden ? new Date() : null },
    });
    if (!count) throw new NotFoundException({ error: 'not_found' });
    return { id, hidden };
  }
}
