import { HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ReportEntity, Role, type User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

/** Admin on/off switches. A switch with no row is on. */
export const FEATURES = ['anonymous_grading', 'bulk_upload'] as const;
export type Feature = (typeof FEATURES)[number];

export const AUDIENCES = ['all', 'teacher', 'learner'] as const;
export type Audience = (typeof AUDIENCES)[number];

export const REPORT_REASONS = ['wrong', 'offensive', 'spam', 'other'] as const;

/** Settings an admin controls that the rest of the app reads: switches, blocked visitors, the banner, reports. */
@Injectable()
export class PlatformService {
  constructor(private readonly prisma: PrismaService) {}

  async features(): Promise<Record<Feature, boolean>> {
    const rows = await this.prisma.featureFlag.findMany();
    return Object.fromEntries(
      FEATURES.map((key) => [key, rows.find((r) => r.key === key)?.enabled ?? true]),
    ) as Record<Feature, boolean>;
  }

  /** Refuses the call while an admin has the feature switched off. */
  async assertEnabled(feature: Feature): Promise<void> {
    const row = await this.prisma.featureFlag.findUnique({ where: { key: feature } });
    if (row && !row.enabled) {
      throw new HttpException({ error: `${feature}_paused` }, HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  async assertNotBlocked(clientHash: string): Promise<void> {
    const blocked = await this.prisma.blockedClient.findUnique({ where: { clientHash } });
    if (blocked) throw new HttpException({ error: 'blocked' }, HttpStatus.FORBIDDEN);
  }

  /** The newest running banner this caller should see; anonymous visitors see only `all`. */
  async announcement(user: User | null) {
    const audiences: Audience[] = ['all'];
    if (user?.role === Role.teacher || user?.role === Role.admin) audiences.push('teacher');
    if (user?.role === Role.learner || user?.role === Role.admin) audiences.push('learner');
    return this.prisma.announcement.findFirst({
      where: { endedAt: null, audience: { in: audiences } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, message: true, audience: true, createdAt: true },
    });
  }

  async report(
    who: { user: User | null; clientHash: string },
    dto: { entityType: ReportEntity; entityId: string; reason: string; details?: string },
  ) {
    const exists =
      dto.entityType === ReportEntity.question
        ? await this.prisma.question.count({ where: { id: dto.entityId } })
        : await this.prisma.exam.count({ where: { id: dto.entityId } });
    if (!exists) throw new NotFoundException({ error: 'not_found' });
    const report = await this.prisma.report.create({
      data: {
        reporterId: who.user?.id ?? null,
        clientHash: who.clientHash,
        entityType: dto.entityType,
        entityId: dto.entityId,
        reason: dto.reason,
        details: dto.details?.trim() || null,
      },
      select: { id: true },
    });
    return { id: report.id };
  }
}
