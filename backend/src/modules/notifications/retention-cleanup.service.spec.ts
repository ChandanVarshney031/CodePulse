import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { RetentionCleanupService } from './retention-cleanup.service';

describe('RetentionCleanupService', () => {
  let service: RetentionCleanupService;
  let activities: Array<{ id: string; createdAt: Date }>;
  let notifications: Array<{ id: string; isRead: boolean; createdAt: Date }>;

  beforeEach(async () => {
    const now = new Date('2026-12-18T00:00:00.000Z');
    const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

    activities = [
      { id: 'act-old-1', createdAt: daysAgo(91) },
      { id: 'act-old-2', createdAt: daysAgo(120) },
      { id: 'act-old-3', createdAt: daysAgo(95) },
      { id: 'act-boundary', createdAt: daysAgo(90) },
      { id: 'act-fresh', createdAt: daysAgo(10) },
    ];

    notifications = [
      { id: 'notif-read-old-1', isRead: true, createdAt: daysAgo(31) },
      { id: 'notif-read-old-2', isRead: true, createdAt: daysAgo(45) },
      { id: 'notif-read-boundary', isRead: true, createdAt: daysAgo(30) },
      { id: 'notif-unread-old', isRead: false, createdAt: daysAgo(180) },
      { id: 'notif-read-fresh', isRead: true, createdAt: daysAgo(5) },
    ];

    const prismaMock = {
      activity: {
        count: jest.fn(({ where }) =>
          Promise.resolve(
            activities.filter((a) => a.createdAt < where.createdAt.lt).length,
          ),
        ),
        findMany: jest.fn(({ where, take }) =>
          Promise.resolve(
            activities
              .filter((a) => a.createdAt < where.createdAt.lt)
              .slice(0, take)
              .map((a) => ({ id: a.id })),
          ),
        ),
        deleteMany: jest.fn(({ where }) => {
          const ids = new Set<string>(where.id.in);
          const before = activities.length;
          activities = activities.filter((a) => !ids.has(a.id));
          return Promise.resolve({ count: before - activities.length });
        }),
      },
      notification: {
        count: jest.fn(({ where }) =>
          Promise.resolve(
            notifications.filter(
              (n) =>
                n.isRead === where.isRead && n.createdAt < where.createdAt.lt,
            ).length,
          ),
        ),
        findMany: jest.fn(({ where, take }) =>
          Promise.resolve(
            notifications
              .filter(
                (n) =>
                  n.isRead === where.isRead && n.createdAt < where.createdAt.lt,
              )
              .slice(0, take)
              .map((n) => ({ id: n.id })),
          ),
        ),
        deleteMany: jest.fn(({ where }) => {
          const ids = new Set<string>(where.id.in);
          const before = notifications.length;
          notifications = notifications.filter(
            (n) => !(ids.has(n.id) && n.isRead === true),
          );
          return Promise.resolve({ count: before - notifications.length });
        }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RetentionCleanupService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get(RetentionCleanupService);
  });

  it('deletes expired activities and read notifications in batches while preserving boundary & unread rows', async () => {
    const now = new Date('2026-12-18T00:00:00.000Z');
    const result = await service.runCleanup({
      activityRetentionDays: 90,
      notificationRetentionDays: 30,
      batchSize: 2,
      now,
    });

    expect(result.dryRun).toBe(false);
    expect(result.activitiesDeleted).toBe(3);
    expect(result.notificationsDeleted).toBe(2);

    // Boundary (exact cutoff) and fresh rows remain
    expect(activities.map((a) => a.id)).toEqual(['act-boundary', 'act-fresh']);
    // Unread notifications are never deleted regardless of age
    expect(notifications.map((n) => n.id)).toEqual([
      'notif-read-boundary',
      'notif-unread-old',
      'notif-read-fresh',
    ]);

    // Safe to run twice (idempotent)
    const secondRun = await service.runCleanup({
      activityRetentionDays: 90,
      notificationRetentionDays: 30,
      batchSize: 2,
      now,
    });
    expect(secondRun.activitiesDeleted).toBe(0);
    expect(secondRun.notificationsDeleted).toBe(0);
  });

  it('counts eligible records in dry-run mode without deleting', async () => {
    const now = new Date('2026-12-18T00:00:00.000Z');
    const result = await service.runCleanup({
      activityRetentionDays: 90,
      notificationRetentionDays: 30,
      dryRun: true,
      now,
    });

    expect(result.dryRun).toBe(true);
    expect(result.activitiesDeleted).toBe(3);
    expect(result.notificationsDeleted).toBe(2);
    expect(activities).toHaveLength(5);
    expect(notifications).toHaveLength(5);
  });
});
