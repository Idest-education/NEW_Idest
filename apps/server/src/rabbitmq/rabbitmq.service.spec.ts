import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import amqp from 'amqplib';
import type { ConfigService } from '@nestjs/config';
import { RabbitMQService, redactAmqpUrl } from './rabbitmq.service.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('redactAmqpUrl', () => {
  it('removes the password from a credentialed broker url', () => {
    const out = redactAmqpUrl('amqps://user:sup3rs3cret@broker.example.com/vhost');
    expect(out).not.toContain('sup3rs3cret');
    expect(out).toBe('amqps://user:***@broker.example.com/vhost');
  });

  it('leaves a local url without credentials readable', () => {
    expect(redactAmqpUrl('amqp://localhost:5672')).toBe('amqp://localhost:5672');
  });

  it('never returns the original string when a password is present', () => {
    const raw = 'amqps://u:p@h/v';
    expect(redactAmqpUrl(raw)).not.toBe(raw);
  });

  it('degrades safely on an unparseable url rather than echoing it', () => {
    expect(redactAmqpUrl('not a url')).toBe('<redacted>');
  });
});

describe('RabbitMQService broker failure handling', () => {
  function fakeBroker() {
    const conn = new EventEmitter() as EventEmitter & Record<string, unknown>;
    const channel = new EventEmitter() as EventEmitter & Record<string, unknown>;
    channel.assertQueue = vi.fn().mockResolvedValue(undefined);
    channel.close = vi.fn().mockResolvedValue(undefined);
    conn.createChannel = vi.fn().mockResolvedValue(channel);
    conn.close = vi.fn().mockResolvedValue(undefined);
    return { conn, channel };
  }

  function makeService(conn: unknown) {
    vi.spyOn(amqp, 'connect').mockResolvedValue(conn as never);
    const config = { get: () => 'amqp://user:pw@localhost:5672' } as unknown as ConfigService;
    return new RabbitMQService(config, {} as never);
  }

  it('survives an error event on the connection instead of crashing the process', async () => {
    const { conn } = fakeBroker();
    const service = makeService(conn);
    await service.onModuleInit();
    expect(service.isBrokerConnected()).toBe(true);

    // amqplib emits this on a dropped socket. An EventEmitter with no 'error'
    // listener throws, which takes the whole API server down.
    expect(() => conn.emit('error', new Error('read ETIMEDOUT'))).not.toThrow();
    expect(service.isBrokerConnected()).toBe(false);
  });

  it('survives an error event on the channel', async () => {
    const { conn, channel } = fakeBroker();
    const service = makeService(conn);
    await service.onModuleInit();

    expect(() => channel.emit('error', new Error('channel died'))).not.toThrow();
    expect(service.isBrokerConnected()).toBe(false);
  });

  it('marks itself disconnected when the connection closes', async () => {
    const { conn } = fakeBroker();
    const service = makeService(conn);
    await service.onModuleInit();

    conn.emit('close');
    expect(service.isBrokerConnected()).toBe(false);
  });

  it('refuses to publish once the broker has dropped, rather than throwing', async () => {
    const { conn } = fakeBroker();
    const service = makeService(conn);
    await service.onModuleInit();
    conn.emit('error', new Error('read ETIMEDOUT'));

    await expect(
      service.publishScoringJob({
        submissionId: 's-1', assignmentId: 'a-1', studentId: 'stu-1', batchId: null, attemptNumber: 1,
        taskPrompt: 'p', taskType: 'task_2', essayText: 'e', wordCount: 1,
        submittedAt: new Date().toISOString(), graderVersionId: null,
      }),
    ).resolves.toBe(false);
  });

  it('attaches the custom grader to a scoring job, and holds the job back if the grader is gone', async () => {
    const { conn, channel } = fakeBroker();
    const send = vi.fn().mockReturnValue(true);
    channel.sendToQueue = send;
    const findUnique = vi.fn();
    vi.spyOn(amqp, 'connect').mockResolvedValue(conn as never);
    const config = { get: () => 'amqp://localhost' } as unknown as ConfigService;
    const service = new RabbitMQService(config, { graderVersion: { findUnique } } as never);
    await service.onModuleInit();
    const job = {
      submissionId: 's-1', assignmentId: null, studentId: null, batchId: null, attemptNumber: null,
      taskPrompt: 'p', taskType: 'task_2', essayText: 'e', wordCount: 1,
      submittedAt: new Date().toISOString(), graderVersionId: 'gv-1',
    };

    findUnique.mockResolvedValueOnce(null);
    await expect(service.publishScoringJob(job)).resolves.toBe(false);
    expect(send).not.toHaveBeenCalled();

    findUnique.mockResolvedValueOnce({
      id: 'gv-1', scaleMax: 10, systemPrompt: 'Be kind.', criteria: [], grader: { name: 'Grade 6' },
    });
    await expect(service.publishScoringJob(job)).resolves.toBe(true);
    const sent = JSON.parse((send.mock.calls[0][1] as Buffer).toString());
    expect(sent.grader).toEqual({ versionId: 'gv-1', name: 'Grade 6', scaleMax: 10, systemPrompt: 'Be kind.', criteria: [] });
  });
});
