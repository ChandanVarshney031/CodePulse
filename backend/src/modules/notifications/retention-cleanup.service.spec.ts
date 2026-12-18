import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DEFAULT_ACTIVITY_RETENTION_DAYS,
  DEFAULT_NOTIFICATION_RETENTION_DAYS,
  RetentionCleanupService,
} from './retention-cleanup.service';

interface MockRow {
  id: string;
  isRead?: boolean;
  createdAt: Date;
}

function createRetentionHarness(
  initialNotifications: MockRow[],
  initialActivities: MockRow[],
  configMap: Record<string, string | undefined> = {},
) {
  const notifications = initialNotifications.map((r) => ({ ...r }));
  const activities = initialActivities.map((r) => ({ ...r }));

  const matchesWhere = (row: MockRow, where: Record<string, any>): boolean => {
    if (where.isRead !== undefined && row.isRead !== where.isRead) {
      return false;
    }
    if (where.createdAt?.lt && !(row.createdAt < where.createdAt.lt)) {
      return false;
    }
    if (where.id?.in && !where.id.in.includes(row.id)) {
      return false;
    }
    return true;
  };

  const makeDelegate = (rows: MockRow[]) => ({
    count: jest.fn(async ({ where }: { where: Record<string, any> }) => {
      return rows.filter((r) => matchesWhere(r, where)).length;
    }),
    findMany: jest.fn(
      async ({
        where,
        take,
      }: {
        where: Record<string, any>;
        take: number;
      }) => {
        return rows
          .filter((r) => matchesWhere(r, where))
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .slice(0, take)
          .map((r) => ({ id: r.id }));
      },
    ),
    deleteMany: jest.fn(async ({ where }: { where: Record<string, any> }) => {
      let deleted = 0;
      for (let i = rows.length - 1; i >= 0; i--) {
        if (matchesWhere(rows[i], where)) {
          rows.splice(i, 1);
          deleted++;
        }
      }
      return { count: deleted };
    }),
  });

  const prisma = {
    notification: makeDelegate(notifications),
    activity: makeDelegate(activities),
  };

  const configService = {
    get: jest.fn((key: string) => configMap[key]),
  };

  const service = new RetentionCleanupService(
    prisma as unknown as PrismaService,
    configService as unknown as ConfigService,
  );

  return { prisma, notifications, activities, configService, service };
}

describe('RetentionCleanupService (#7825)', () => {
  const now = new Date('2026-12-17T03:00:00.000Z');
  const dayMs = 86_400_000;

  it('respects exact boundary dates and never deletes unread notifications', async () => {
    const notifCutoff = new Date(
      now.getTime() - DEFAULT_NOTIFICATION_RETENTION_DAYS * dayMs,
    );
    const actCutoff = new Date(
      now.getTime() - DEFAULT_ACTIVITY_RETENTION_DAYS * dayMs,
    );

    const h = createRetentionHarness(
      [
        {
          id: 'n-read-old',
          isRead: true,
          createdAt: new Date(notifCutoff.getTime() - 1),
        },
        {
          id: 'n-read-boundary',
          isRead: true,
          createdAt: new Date(notifCutoff.getTime()),
        },
        {
          id: 'n-read-fresh',
          isRead: true,
          createdAt: new Date(notifCutoff.getTime() + 1),
        },
        {
          id: 'n-unread-ancient',
          isRead: false,
          createdAt: new Date(now.getTime() - 365 * dayMs),
        },
      ],
      [
        {
          id: 'a-old',
          createdAt: new Date(actCutoff.getTime() - 1),
        },
        {
          id: 'a-boundary',
          createdAt: new Date(actCutoff.getTime()),
        },
        {
          id: 'a-fresh',
          createdAt: new Date(actCutoff.getTime() + 1),
        },
      ],
    );

    const summary = await h.service.runCleanup({ now });

    expect(summary).toEqual({
      dryRun: false,
      notificationCutoff: notifCutoff,
      activityCutoff: actCutoff,
      notificationsDeleted: 1,
      activitiesDeleted: 1,
      notificationsEligible: 1,
      activitiesEligible: 1,
      notificationBatches: 1,
      activityBatches: 1,
    });

    expect(h.notifications.map((n) => n.id)).toEqual([
      'n-read-boundary',
      'n-read-fresh',
      'n-unread-ancient',
    ]);
    expect(h.activities.map((a) => a.id)).toEqual(['a-boundary', 'a-fresh']);
  });

  it('deletes in configured batches and is idempotent when run twice', async () => {
    const oldNotifs = Array.from({ length: 5 }, (_, i) => ({
      id: `n-${i}`,
      isRead: true,
      createdAt: new Date(now.getTime() - (40 + i) * dayMs),
    }));
    const oldActivities = Array.from({ length: 5 }, (_, i) => ({
      id: `a-${i}`,
      createdAt: new Date(now.getTime() - (100 + i) * dayMs),
    }));

    const h = createRetentionHarness(oldNotifs, oldActivities, {
      NOTIFICATION_RETENTION_DAYS: '14',
      ACTIVITY_RETENTION_DAYS: '60',
      RETENTION_CLEANUP_BATCH_SIZE: '2',
    });

    const first = await h.service.runCleanup({ now });
    expect(first.notificationsDeleted).toBe(5);
    expect(first.activitiesDeleted).toBe(5);
    expect(first.notificationBatches).toBe(3);
    expect(first.activityBatches).toBe(3);
    expect(h.prisma.notification.deleteMany).toHaveBeenCalledTimes(3);
    expect(h.prisma.activity.deleteMany).toHaveBeenCalledTimes(3);
    expect(h.notifications).toHaveLength(0);
    expect(h.activities).toHaveLength(0);

    // Running a second time is safe and deletes nothing
    const second = await h.service.runCleanup({ now });
    expect(second.notificationsDeleted).toBe(0);
    expect(second.activitiesDeleted).toBe(0);
    expect(second.notificationBatches).toBe(0);
    expect(second.activityBatches).toBe(0);
  });

  it('supports dry-run mode without deleting any rows and logs eligible counts', async () => {
    const h = createRetentionHarness(
      [
        {
          id: 'n-read-old',
          isRead: true,
          createdAt: new Date(now.getTime() - 45 * dayMs),
        },
        {
          id: 'n-unread-old',
          isRead: false,
          createdAt: new Date(now.getTime() - 200 * dayMs),
        },
      ],
      [
        {
          id: 'a-old-1',
          createdAt: new Date(now.getTime() - 120 * dayMs),
        },
        {
          id: 'a-old-2',
          createdAt: new Date(now.getTime() - 150 * dayMs),
        },
      ],
      {
        RETENTION_CLEANUP_DRY_RUN: 'true',
        RETENTION_CLEANUP_BATCH_SIZE: '1',
      },
    );

    const logSpy = jest.spyOn((h.service as any).logger, 'log');
    const summary = await h.service.runCleanup({ now });

    expect(summary.dryRun).toBe(true);
    expect(summary.notificationsDeleted).toBe(0);
    expect(summary.activitiesDeleted).toBe(0);
    expect(summary.notificationsEligible).toBe(1);
    expect(summary.activitiesEligible).toBe(2);
    expect(summary.notificationBatches).toBe(1);
    expect(summary.activityBatches).toBe(2);
    expect(h.prisma.notification.deleteMany).not.toHaveBeenCalled();
    expect(h.prisma.activity.deleteMany).not.toHaveBeenCalled();
    expect(h.notifications).toHaveLength(2);
    expect(h.activities).toHaveLength(2);
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('[DRY-RUN]'),
    );
  });

  it('rejects invalid retention days or batch sizes before querying', async () => {
    const h = createRetentionHarness([], []);
    await expect(
      h.service.runCleanup({ now, notificationRetentionDays: 0 }),
    ).rejects.toThrow('NOTIFICATION_RETENTION_DAYS');
    await expect(
      h.service.runCleanup({ now, activityRetentionDays: -1 }),
    ).rejects.toThrow('ACTIVITY_RETENTION_DAYS');
    await expect(
      h.service.runCleanup({ now, batchSize: 0 }),
    ).rejects.toThrow('RETENTION_CLEANUP_BATCH_SIZE');
  });
});
