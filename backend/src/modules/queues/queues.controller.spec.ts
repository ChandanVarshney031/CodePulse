import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { QueuesAdminGuard } from './queues-admin.guard';
import { QueuesController } from './queues.controller';
import type { DeadLetterQueueService } from './dlq.service';
import type { FailedJobsService } from './failed-jobs.service';

describe('QueuesController (Admin Failed Jobs Endpoints)', () => {
  it('enforces JwtAuthGuard followed by QueuesAdminGuard on all routes', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, QueuesController)).toEqual([
      JwtAuthGuard,
      QueuesAdminGuard,
    ]);

    const guard = new QueuesAdminGuard({
      get: () => 'admin-1',
    } as unknown as ConfigService);

    const nonAdminCtx = {
      switchToHttp: () => ({ getRequest: () => ({ user: { id: 'user-2' } }) }),
    } as unknown as ExecutionContext;
    expect(() => guard.canActivate(nonAdminCtx)).toThrow(ForbiddenException);

    const adminCtx = {
      switchToHttp: () => ({ getRequest: () => ({ user: { id: 'admin-1' } }) }),
    } as unknown as ExecutionContext;
    expect(guard.canActivate(adminCtx)).toBe(true);
  });

  it('delegates list, retry, and remove failed jobs to FailedJobsService', async () => {
    const failedJobs = {
      listFailedJobs: jest.fn().mockResolvedValue({
        queues: ['github-sync'],
        total: 1,
        jobs: [{ id: 'j1', queue: 'github-sync', error: 'Timeout' }],
      }),
      retryFailedJob: jest.fn().mockResolvedValue({
        status: 'retried',
        queue: 'github-sync',
        jobId: 'j1',
        category: 'sync',
        idempotencyKey: 'sync:github-sync:abc',
      }),
      removeFailedJob: jest.fn().mockResolvedValue({
        removed: true,
        queue: 'github-sync',
        jobId: 'j1',
      }),
    } as unknown as FailedJobsService;

    const controller = new QueuesController(
      {} as DeadLetterQueueService,
      undefined,
      failedJobs,
    );

    const listed = await controller.listFailedJobs('github-sync', '20', '0');
    expect(listed.total).toBe(1);
    expect(failedJobs.listFailedJobs).toHaveBeenCalledWith({
      queue: 'github-sync',
      limit: 20,
      offset: 0,
    });

    const retried = await controller.retryFailedJob('github-sync', 'j1');
    expect(retried.status).toBe('retried');

    const removed = await controller.removeFailedJob('github-sync', 'j1');
    expect(removed.removed).toBe(true);
  });
});
