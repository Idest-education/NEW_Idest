import { describe, expect, it, vi } from 'vitest';
import { Role } from '@prisma/client';
import { PlatformService } from './platform.service.js';

function setup(flags: { key: string; enabled: boolean }[] = []) {
  const prisma = {
    featureFlag: {
      findMany: vi.fn().mockResolvedValue(flags),
      findUnique: vi.fn(({ where }) => flags.find((f) => f.key === where.key) ?? null),
    },
    announcement: { findFirst: vi.fn() },
  };
  return { prisma, service: new PlatformService(prisma as never) };
}

describe('PlatformService', () => {
  it('treats a switch with no row as on', async () => {
    const t = setup([{ key: 'bulk_upload', enabled: false }]);
    await expect(t.service.features()).resolves.toEqual({ anonymous_grading: true, bulk_upload: false });
    await expect(t.service.assertEnabled('anonymous_grading')).resolves.toBeUndefined();
    await expect(t.service.assertEnabled('bulk_upload')).rejects.toMatchObject({ response: { error: 'bulk_upload_paused' } });
  });

  it('shows anonymous visitors only banners meant for everyone', async () => {
    const t = setup();
    await t.service.announcement(null);
    expect(t.prisma.announcement.findFirst.mock.calls[0][0].where.audience).toEqual({ in: ['all'] });
    await t.service.announcement({ role: Role.teacher } as never);
    expect(t.prisma.announcement.findFirst.mock.calls[1][0].where.audience).toEqual({ in: ['all', 'teacher'] });
  });
});
