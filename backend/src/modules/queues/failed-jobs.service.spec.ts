import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import {
  FailedJobsService,
  sanitizeErrorSummary,
  sanitizePayloadSummary,
} from './failed-jobs.service';

function makeMockJob(overrides: Partial<Record<string, unknown>> = {}): Job {
  return {
    id: 'job-1',
    name: 'sync-profile',
    data: {
      userId: 'user-1',
      accessToken: 'ghp_secretTokenValue1234567890123456',
      note: 'normal field',
    },
    failedReason: 'Upstream failed with Bearer secret-abc-123',
    attemptsMade: 3,
    opts: { attempts: 3 },
    finishedOn: 1797700000000,
    getState: jest.fn().mockResolvedValue('failed'),
    retry: jest.fn().mockResolvedValue(undefined),
    remove: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as Job;
}

function makeMockQueue(jobs: Job[] = []): Queue {
  return {
    getFailedCount: jest.fn().mockResolvedValue(jobs.length),
    getFailed: jest.fn().mockResolvedValue(jobs),
    getJob: jest.fn(async (id: string) =>
      jobs.find((j) => String(j.id) === id) ?? null,
    ),
  } as unknown as Queue;
}

describe('FailedJobsService', () => {
  it('masks sensitive keys and inline secrets while bounding payload size', () => {
    const huge = 'x'.repeat(2000);
    const { payloadSummary, payloadTruncated } = sanitizePayloadSummary(
      {
        userId: 'u1',
        accessToken: 'super-secret',
        password: 'pw',
        webhookUrl: 'https://discord.com/api/webhooks/1/2',
        email: 'dev@example.com',
        nested: {
          authorizationHeader: 'Bearer abcdef1234567890',
          safeField: huge,
        },
      },
      300,
    );

    expect(payloadTruncated).toBe(true);
    expect(Buffer.byteLength(payloadSummary, 'utf8')).toBeLessThanOrEqual(300);
    expect(payloadSummary).toContain('[REDACTED]');
    expect(payloadSummary).not.toContain('super-secret');
    expect(payloadSummary).not.toContain('abcdef1234567890');
    expect(payloadSummary).not.toContain('dev@example.com');

    const safeError = sanitizeErrorSummary(
      'Auth failure Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456.sig123456',
    );
    expect(safeError).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(safeError).toContain('[REDACTED]');
  });

  it('lists failed jobs across queues with masked payloads and deterministic idempotency keys', async () => {
    const syncJob = makeMockJob({ id: 'sync-101', name: 'sync-user' });
    const notifyJob = makeMockJob({
      id: 'notif-202',
      name: 'weekly-digest',
      data: { outboxId: 'outbox-9', recipientEmail: 'user@test.dev' },
      failedReason: 'SMTP timeout',
    });

    const service = new FailedJobsService(
      makeMockQueue([]),
      makeMockQueue([]),
      makeMockQueue([syncJob]),
      makeMockQueue([]),
      makeMockQueue([]),
      makeMockQueue([]),
      makeMockQueue([notifyJob]),
    );

    const all = await service.listFailedJobs();
    expect(all.total).toBe(2);
    expect(all.jobs).toHaveLength(2);
    const listedSync = all.jobs.find((j) => j.id === 'sync-101');
    expect(listedSync?.category).toBe('sync');
    expect(listedSync?.payloadSummary).not.toContain('ghp_secretTokenValue');
    expect(listedSync?.payloadSummary).toContain('[REDACTED]');
    expect(listedSync?.error).not.toContain('secret-abc-123');

    const filtered = await service.listFailedJobs({
      queue: 'queue-notifications-push',
    });
    expect(filtered.total).toBe(1);
    expect(filtered.jobs[0].category).toBe('notifications');
    expect(filtered.jobs[0].payloadSummary).not.toContain('user@test.dev');
  });

  it('enforces idempotency on repeated or concurrent retries', async () => {
    const job = makeMockJob({ id: 'calc-1', name: 'evaluate-battle' });
    const queue = makeMockQueue([job]);
    const service = new FailedJobsService(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      queue,
      undefined,
    );

    const first = await service.retryFailedJob('queue-battles-eval', 'calc-1');
    expect(first.status).toBe('retried');
    expect(first.category).toBe('calculations');
    expect(job.retry).toHaveBeenCalledTimes(1);

    // Repeating retry for the same idempotency scope does not re-trigger job.retry()
    const second = await service.retryFailedJob('queue-battles-eval', 'calc-1');
    expect(second.status).toBe('already_retried');
    expect(job.retry).toHaveBeenCalledTimes(1);

    // Non-failed / waiting job also short-circuits cleanly
    (job.getState as jest.Mock).mockResolvedValueOnce('waiting');
    const waitingRes = await service.retryFailedJob('queue-battles-eval', 'calc-1');
    expect(waitingRes.status).toBe('already_retried');
  });

  it('handles remove and validation errors properly', async () => {
    const job = makeMockJob({ id: 'rem-1' });
    const queue = makeMockQueue([job]);
    const service = new FailedJobsService(
      queue,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    );

    await expect(service.listFailedJobs({ queue: 'bad-queue' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.retryFailedJob('challenges', 'missing')).rejects.toThrow(
      NotFoundException,
    );

    (job.getState as jest.Mock).mockResolvedValueOnce('unknown_state');
    await expect(service.retryFailedJob('challenges', 'rem-1')).rejects.toThrow(
      ConflictException,
    );

    (job.getState as jest.Mock).mockResolvedValueOnce('active');
    await expect(service.removeFailedJob('challenges', 'rem-1')).rejects.toThrow(
      BadRequestException,
    );

    (job.getState as jest.Mock).mockResolvedValueOnce('failed');
    const removed = await service.removeFailedJob('challenges', 'rem-1');
    expect(removed).toEqual({
      removed: true,
      queue: 'challenges',
      jobId: 'rem-1',
    });
    expect(job.remove).toHaveBeenCalledTimes(1);
  });
});
