import { describe, expect, it, vi } from 'vitest';
import { Role, UserStatus } from '@prisma/client';
import { AdminService } from './admin.service.js';

const ADMIN = { id: 'admin-1', clerkUserId: 'clerk_admin', role: Role.admin } as never;
const TEACHER = { id: 'user-1', clerkUserId: 'clerk_user', email: 'T@example.com', role: Role.teacher, status: UserStatus.active };

function setup(target: object | null = TEACHER) {
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(target), update: vi.fn() },
    auditEvent: { create: vi.fn() },
    question: { findUnique: vi.fn(), update: vi.fn() },
    submission: { findUnique: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 3 }) },
    $transaction: vi.fn((ops: unknown[]) => Promise.all(ops)),
  };
  const audit = { logEvent: vi.fn() };
  const clerk = {
    users: { updateUserMetadata: vi.fn(), banUser: vi.fn(), unbanUser: vi.fn(), deleteUser: vi.fn() },
    actorTokens: { create: vi.fn().mockResolvedValue({ token: 'tok', url: 'https://clerk/ticket' }) },
  };
  const service = new AdminService(prisma as never, audit as never, {} as never, {} as never, clerk as never);
  return { prisma, audit, clerk, service };
}

describe('AdminService users', () => {
  it('never lets an admin change their own account', async () => {
    const t = setup();
    await expect(t.service.setRole(ADMIN, 'admin-1', { role: 'learner' })).rejects.toMatchObject({
      response: { error: 'cannot_change_self' },
    });
    await expect(t.service.setSuspended(ADMIN, 'admin-1', true)).rejects.toMatchObject({
      response: { error: 'cannot_change_self' },
    });
  });

  it('mirrors a role change to Clerk before the database, and audits it', async () => {
    const t = setup();
    await t.service.setRole(ADMIN, 'user-1', { role: 'learner' });
    expect(t.clerk.users.updateUserMetadata).toHaveBeenCalledWith('clerk_user', { publicMetadata: { role: 'learner' } });
    expect(t.prisma.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: { role: 'learner' } });
    expect(t.prisma.auditEvent.create.mock.calls[0][0].data).toMatchObject({
      eventType: 'admin.user_role_changed',
      metadata: { from: 'teacher', to: 'learner' },
    });
  });

  it('leaves the database alone when Clerk refuses', async () => {
    const t = setup();
    t.clerk.users.banUser.mockRejectedValue(new Error('down'));
    await expect(t.service.setSuspended(ADMIN, 'user-1', true)).rejects.toMatchObject({
      response: { error: 'auth_provider_failed' },
    });
    expect(t.prisma.user.update).not.toHaveBeenCalled();
  });

  it('suspends with a Clerk ban and reactivates with an unban', async () => {
    const t = setup();
    await expect(t.service.setSuspended(ADMIN, 'user-1', true)).resolves.toEqual({ id: 'user-1', status: 'suspended' });
    expect(t.clerk.users.banUser).toHaveBeenCalledWith('clerk_user');
    await t.service.setSuspended(ADMIN, 'user-1', false);
    expect(t.clerk.users.unbanUser).toHaveBeenCalledWith('clerk_user');
  });

  it('deletes only when the typed email matches, keeping the row', async () => {
    const t = setup();
    await expect(t.service.deleteUser(ADMIN, 'user-1', 'other@example.com')).rejects.toMatchObject({
      response: { error: 'email_mismatch' },
    });
    await t.service.deleteUser(ADMIN, 'user-1', 't@example.com');
    expect(t.prisma.user.update.mock.calls[0][0].data.status).toBe(UserStatus.deleted);
    expect(t.clerk.users.deleteUser).toHaveBeenCalledWith('clerk_user');
  });

  it('refuses to impersonate another admin and logs every impersonation', async () => {
    await expect(setup({ ...TEACHER, role: Role.admin }).service.impersonate(ADMIN, 'user-1')).rejects.toMatchObject({
      response: { error: 'cannot_impersonate_admin' },
    });
    const t = setup();
    await expect(t.service.impersonate(ADMIN, 'user-1')).resolves.toEqual({ token: 'tok', url: 'https://clerk/ticket' });
    expect(t.clerk.actorTokens.create.mock.calls[0][0]).toMatchObject({ userId: 'clerk_user', actor: { sub: 'clerk_admin' } });
    expect(t.audit.logEvent).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'admin.impersonation_started' }));
  });
});

describe('AdminService essays and questions', () => {
  it('logs every essay an admin opens and never returns the IP hash', async () => {
    const t = setup();
    t.prisma.submission.findUnique.mockResolvedValue({ id: 'sub-1', clientHash: 'h', graderVersion: null });
    const res = await t.service.submission(ADMIN, 'sub-1');
    expect(res).not.toHaveProperty('clientHash');
    expect(t.audit.logEvent).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'admin.submission_viewed', entityId: 'sub-1' }));
  });

  it('merges a duplicate: moves its essays, hides it, keeps a chart', async () => {
    const t = setup();
    t.prisma.question.findUnique
      .mockResolvedValueOnce({ id: 'q-dup', taskType: 'task_1', hiddenAt: null, imageUrl: 'chart.png' })
      .mockResolvedValueOnce({ id: 'q-main', taskType: 'task_1', hiddenAt: null, imageUrl: null });
    await expect(t.service.mergeQuestion(ADMIN, 'q-dup', 'q-main')).resolves.toEqual({ id: 'q-dup', intoId: 'q-main', essaysMoved: 3 });
    expect(t.prisma.submission.updateMany).toHaveBeenCalledWith({ where: { questionId: 'q-dup' }, data: { questionId: 'q-main' } });
    expect(t.prisma.question.update).toHaveBeenCalledWith({ where: { id: 'q-main' }, data: { imageUrl: 'chart.png' } });
  });

  it('refuses to merge across task types', async () => {
    const t = setup();
    t.prisma.question.findUnique
      .mockResolvedValueOnce({ id: 'a', taskType: 'task_1' })
      .mockResolvedValueOnce({ id: 'b', taskType: 'task_2' });
    await expect(t.service.mergeQuestion(ADMIN, 'a', 'b')).rejects.toMatchObject({ response: { error: 'task_type_mismatch' } });
  });
});
