import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  MetricSnapshotsService,
  SNAPSHOT_SCHEMA_VERSION,
  computeMetricDeltas,
  toUtcSnapshotDay,
} from './metric-snapshots.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { PrivacyService } from './privacy.service';

function makeMockPrisma() {
  const users = new Map<string, any>();
  const userSettings = new Map<string, any>();
  const snapshots = new Map<string, any>();
  let seq = 1;

  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => {
        const u = users.get(where.id);
        if (!u) return null;
        return {
          ...u,
          userSettings: userSettings.get(where.id) ?? null,
        };
      }),
      findMany: jest.fn(async ({ where }: any) => {
        const list = Array.from(users.values()).filter((u) => {
          if (where?.deletedAt === null && u.deletedAt != null) return false;
          if (where?.isAnonymized === false && u.isAnonymized) return false;
          if (where?.OR) {
            const settings = userSettings.get(u.id);
            return settings?.metricSnapshotsEnabled === true;
          }
          return true;
        });
        return list.map((u) => ({
          ...u,
          userSettings: userSettings.get(u.id) ?? null,
        }));
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const u = users.get(where.id);
        if (!u) throw new Error('Not found');
        u.settings = data.settings;
        return u;
      }),
    },
    userSettings: {
      upsert: jest.fn(async ({ where, create, update }: any) => {
        const existing = userSettings.get(where.userId);
        const next = existing ? { ...existing, ...update } : { ...create };
        userSettings.set(where.userId, next);
        return next;
      }),
    },
    userMetricSnapshot: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where.id) {
          return snapshots.get(where.id) ?? null;
        }
        if (where.userId_snapshotDay) {
          const { userId, snapshotDay } = where.userId_snapshotDay;
          return (
            Array.from(snapshots.values()).find(
              (s) => s.userId === userId && s.snapshotDay === snapshotDay,
            ) ?? null
          );
        }
        return null;
      }),
      findMany: jest.fn(async ({ where }: any) => {
        return Array.from(snapshots.values())
          .filter((s) => {
            if (where?.userId && s.userId !== where.userId) return false;
            if (
              where?.capturedAt?.gte &&
              new Date(s.capturedAt).getTime() < where.capturedAt.gte.getTime()
            ) {
              return false;
            }
            return true;
          })
          .sort(
            (a, b) =>
              new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime(),
          );
      }),
      create: jest.fn(async ({ data }: any) => {
        const dup = Array.from(snapshots.values()).find(
          (s) => s.userId === data.userId && s.snapshotDay === data.snapshotDay,
        );
        if (dup) {
          const err: any = new Error('Unique constraint failed');
          err.code = 'P2002';
          throw err;
        }
        const row = {
          id: `snap_${seq++}`,
          ...data,
        };
        snapshots.set(row.id, row);
        return row;
      }),
      delete: jest.fn(async ({ where }: any) => {
        const row = snapshots.get(where.id);
        snapshots.delete(where.id);
        return row;
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        let count = 0;
        for (const [id, row] of Array.from(snapshots.entries())) {
          if (row.userId === where.userId) {
            snapshots.delete(id);
            count += 1;
          }
        }
        return { count };
      }),
    },
    _seedUser(user: any, enabled = false) {
      users.set(user.id, {
        deletedAt: null,
        isAnonymized: false,
        settings: {},
        ...user,
      });
      userSettings.set(user.id, { metricSnapshotsEnabled: enabled });
    },
    _seedSnapshot(snapshot: any) {
      snapshots.set(snapshot.id, snapshot);
    },
  };

  return prisma;
}

describe('MetricSnapshotsService & Self-History Compare (#8658)', () => {
  it('computes accurate metric deltas including zero-baseline edge cases', () => {
    const baseline = {
      score: 70,
      totalCommits: 100,
      totalPRs: 10,
      totalIssues: 0,
      totalReviews: 8,
      totalStars: 20,
      totalRepos: 5,
      followers: 12,
      streak: 4,
      peakStreak: 10,
      xp: 1200,
      rank: 25,
    };
    const current = {
      score: 84,
      totalCommits: 150,
      totalPRs: 8,
      totalIssues: 5,
      totalReviews: 8,
      totalStars: 30,
      totalRepos: 7,
      followers: 15,
      streak: 9,
      peakStreak: 10,
      xp: 1800,
      rank: 15,
    };

    const deltas = computeMetricDeltas(current, baseline);
    expect(deltas.score).toEqual({
      current: 84,
      baseline: 70,
      delta: 14,
      percentChange: 20,
    });
    expect(deltas.totalPRs).toEqual({
      current: 8,
      baseline: 10,
      delta: -2,
      percentChange: -20,
    });
    expect(deltas.totalIssues).toEqual({
      current: 5,
      baseline: 0,
      delta: 5,
      percentChange: null,
    });
    expect(deltas.xp.delta).toBe(600);
    expect(deltas.xp.percentChange).toBe(50);
  });

  it('rejects snapshot creation when user has not opted in', async () => {
    const prisma = makeMockPrisma();
    prisma._seedUser(
      {
        id: 'u1',
        stats: { totalCommits: 50 },
        rating: { overall: 75, xp: 500, rank: 10 },
      },
      false,
    );

    const service = new MetricSnapshotsService(prisma as any);
    await expect(service.getOptInStatus('u1')).resolves.toEqual({ enabled: false });
    await expect(service.createDailySnapshot('u1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('creates at most one versioned snapshot per UTC day per user', async () => {
    const prisma = makeMockPrisma();
    prisma._seedUser(
      {
        id: 'u1',
        stats: {
          totalCommits: 120,
          totalPRs: 14,
          totalIssues: 3,
          totalReviews: 9,
          totalStars: 40,
          totalRepos: 8,
          followers: 22,
          streak: 6,
          longestStreak: 14,
        },
        rating: { overall: 82.5, xp: 2400, rank: 12 },
      },
      false,
    );

    const service = new MetricSnapshotsService(prisma as any);
    await service.setOptIn('u1', true);
    await expect(service.getOptInStatus('u1')).resolves.toEqual({ enabled: true });

    const day1Morning = new Date('2026-12-19T06:00:00.000Z');
    const day1Evening = new Date('2026-12-19T22:45:00.000Z');
    const day2 = new Date('2026-12-20T01:00:00.000Z');

    const first = await service.createDailySnapshot('u1', undefined, day1Morning);
    expect(first.created).toBe(true);
    expect(first.alreadyExistsToday).toBe(false);
    expect(first.snapshot.version).toBe(SNAPSHOT_SCHEMA_VERSION);
    expect(first.snapshot.snapshotDay).toBe(toUtcSnapshotDay(day1Morning));
    expect(first.snapshot.score).toBe(82.5);

    const secondSameDay = await service.createDailySnapshot(
      'u1',
      { totalCommits: 999 },
      day1Evening,
    );
    expect(secondSameDay.created).toBe(false);
    expect(secondSameDay.alreadyExistsToday).toBe(true);
    expect(secondSameDay.snapshot.id).toBe(first.snapshot.id);
    expect(secondSameDay.snapshot.totalCommits).toBe(120);

    const nextDay = await service.createDailySnapshot('u1', undefined, day2);
    expect(nextDay.created).toBe(true);
    expect(nextDay.snapshot.snapshotDay).toBe('2026-12-20');
  });

  it('compares current metrics against past period baseline and deletes snapshots safely', async () => {
    const prisma = makeMockPrisma();
    prisma._seedUser(
      {
        id: 'u1',
        stats: {
          totalCommits: 300,
          totalPRs: 25,
          totalIssues: 12,
          totalReviews: 18,
          totalStars: 90,
          totalRepos: 10,
          followers: 35,
          streak: 11,
          longestStreak: 20,
        },
        rating: { overall: 88, xp: 4500, rank: 4 },
      },
      true,
    );

    prisma._seedSnapshot({
      id: 'snap_old',
      userId: 'u1',
      snapshotDay: '2026-11-25',
      version: 1,
      score: 72,
      totalCommits: 200,
      totalPRs: 15,
      totalIssues: 10,
      totalReviews: 12,
      totalStars: 60,
      totalRepos: 9,
      followers: 25,
      streak: 3,
      peakStreak: 15,
      xp: 3000,
      rank: 14,
      capturedAt: new Date('2026-11-25T10:00:00.000Z'),
    });

    prisma._seedSnapshot({
      id: 'snap_recent',
      userId: 'u1',
      snapshotDay: '2026-12-10',
      version: 1,
      score: 80,
      totalCommits: 250,
      totalPRs: 20,
      totalIssues: 11,
      totalReviews: 15,
      totalStars: 75,
      totalRepos: 10,
      followers: 30,
      streak: 7,
      peakStreak: 15,
      xp: 3800,
      rank: 9,
      capturedAt: new Date('2026-12-10T10:00:00.000Z'),
    });

    prisma._seedSnapshot({
      id: 'snap_other_user',
      userId: 'u2',
      snapshotDay: '2026-12-10',
      version: 1,
      score: 50,
      totalCommits: 50,
      totalPRs: 1,
      totalIssues: 0,
      totalReviews: 0,
      totalStars: 2,
      totalRepos: 2,
      followers: 1,
      streak: 1,
      peakStreak: 1,
      xp: 200,
      rank: 99,
      capturedAt: new Date('2026-12-10T10:00:00.000Z'),
    });

    const service = new MetricSnapshotsService(prisma as any);
    const now = new Date('2026-12-19T12:00:00.000Z');

    const cmp30 = await service.compareWithPast('u1', 30, now);
    expect(cmp30.enabled).toBe(true);
    expect(cmp30.hasCapturedToday).toBe(false);
    expect(cmp30.baselineSnapshot?.id).toBe('snap_old');
    expect(cmp30.series).toHaveLength(2);
    expect(cmp30.deltas.score.delta).toBe(16);
    expect(cmp30.deltas.totalCommits.delta).toBe(100);
    expect(cmp30.deltas.xp.delta).toBe(1500);

    // Ownership check prevents deleting another user's snapshot
    await expect(service.deleteSnapshot('u1', 'snap_other_user')).rejects.toThrow(
      NotFoundException,
    );

    await expect(service.deleteSnapshot('u1', 'snap_old')).resolves.toEqual({
      deleted: true,
      id: 'snap_old',
    });

    const afterSingleDelete = await service.listSnapshots('u1', 90, now);
    expect(afterSingleDelete.map((s) => s.id)).toEqual(['snap_recent']);

    await expect(service.deleteAllSnapshots('u1')).resolves.toEqual({
      deletedCount: 1,
    });
    const afterAllDelete = await service.listSnapshots('u1', 90, now);
    expect(afterAllDelete).toEqual([]);
  });

  it('collects periodic daily snapshots only for opted-in users without today snapshot', async () => {
    const prisma = makeMockPrisma();
    prisma._seedUser(
      {
        id: 'u_opted_in',
        stats: { totalCommits: 100 },
        rating: { overall: 80, xp: 1000, rank: 10 },
      },
      true,
    );
    prisma._seedUser(
      {
        id: 'u_opted_out',
        stats: { totalCommits: 200 },
        rating: { overall: 90, xp: 2000, rank: 5 },
      },
      false,
    );

    const service = new MetricSnapshotsService(prisma as any);
    const now = new Date('2026-12-19T01:00:00.000Z');

    const firstRun = await service.collectPeriodicSnapshots(now);
    expect(firstRun).toEqual({ created: 1, skippedExisting: 0 });

    const secondRun = await service.collectPeriodicSnapshots(now);
    expect(secondRun).toEqual({ created: 0, skippedExisting: 1 });
  });

  it('routes snapshot endpoints through UsersController cleanly', async () => {
    const mockSnapshotService = {
      compareWithPast: jest.fn().mockResolvedValue({ periodDays: 30, series: [] }),
      listSnapshots: jest.fn().mockResolvedValue([]),
      setOptIn: jest.fn().mockResolvedValue({ enabled: true }),
      createDailySnapshot: jest.fn().mockResolvedValue({ created: true }),
      deleteSnapshot: jest.fn().mockResolvedValue({ deleted: true, id: 's1' }),
      deleteAllSnapshots: jest.fn().mockResolvedValue({ deletedCount: 2 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: UsersService, useValue: {} },
        { provide: PrivacyService, useValue: {} },
        { provide: MetricSnapshotsService, useValue: mockSnapshotService },
      ],
    }).compile();

    const controller = module.get<UsersController>(UsersController);
    await controller.compareWithPast({ user: { id: 'u1' } }, '90');
    expect(mockSnapshotService.compareWithPast).toHaveBeenCalledWith('u1', 90);

    await controller.setSnapshotOptIn({ user: { id: 'u1' } }, true);
    expect(mockSnapshotService.setOptIn).toHaveBeenCalledWith('u1', true);

    await controller.createSnapshot({ user: { id: 'u1' } });
    expect(mockSnapshotService.createDailySnapshot).toHaveBeenCalledWith('u1');

    await controller.deleteSnapshot({ user: { id: 'u1' } }, 's1');
    expect(mockSnapshotService.deleteSnapshot).toHaveBeenCalledWith('u1', 's1');

    await controller.deleteAllSnapshots({ user: { id: 'u1' } });
    expect(mockSnapshotService.deleteAllSnapshots).toHaveBeenCalledWith('u1');
  });
});
