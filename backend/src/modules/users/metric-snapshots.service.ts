import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export const SNAPSHOT_SCHEMA_VERSION = 1;

export const SNAPSHOT_METRIC_KEYS = [
  'score',
  'totalCommits',
  'totalPRs',
  'totalIssues',
  'totalReviews',
  'totalStars',
  'totalRepos',
  'followers',
  'streak',
  'peakStreak',
  'xp',
  'rank',
] as const;

export type SnapshotMetricKey = (typeof SNAPSHOT_METRIC_KEYS)[number];

export type MetricSnapshotValues = Record<SnapshotMetricKey, number>;

export interface UserMetricSnapshotRecord extends MetricSnapshotValues {
  id: string;
  userId: string;
  snapshotDay: string;
  version: number;
  capturedAt: string;
}

export interface MetricDeltaEntry {
  current: number;
  baseline: number;
  delta: number;
  percentChange: number | null;
}

export interface SnapshotComparisonResponse {
  enabled: boolean;
  hasCapturedToday: boolean;
  periodDays: number;
  baselineSnapshot: UserMetricSnapshotRecord | null;
  latestSnapshot: UserMetricSnapshotRecord | null;
  currentMetrics: MetricSnapshotValues;
  deltas: Record<SnapshotMetricKey, MetricDeltaEntry>;
  series: UserMetricSnapshotRecord[];
}

export function toUtcSnapshotDay(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function computeMetricDeltas(
  current: MetricSnapshotValues,
  baseline: MetricSnapshotValues,
): Record<SnapshotMetricKey, MetricDeltaEntry> {
  const result = {} as Record<SnapshotMetricKey, MetricDeltaEntry>;
  for (const key of SNAPSHOT_METRIC_KEYS) {
    const curVal = Number.isFinite(current[key]) ? current[key] : 0;
    const baseVal = Number.isFinite(baseline[key]) ? baseline[key] : 0;
    const delta = Number((curVal - baseVal).toFixed(2));
    const percentChange =
      baseVal !== 0
        ? Number((((curVal - baseVal) / Math.abs(baseVal)) * 100).toFixed(1))
        : null;
    result[key] = {
      current: curVal,
      baseline: baseVal,
      delta,
      percentChange,
    };
  }
  return result;
}

export function isMetricSnapshotsOptedIn(
  user:
    | {
        settings?: unknown;
        userSettings?: { metricSnapshotsEnabled?: boolean | null } | null;
      }
    | null
    | undefined,
): boolean {
  if (!user) return false;
  if (user.userSettings?.metricSnapshotsEnabled === false) {
    return false;
  }
  const settingsObj =
    user.settings &&
    typeof user.settings === 'object' &&
    !Array.isArray(user.settings)
      ? (user.settings as Record<string, unknown>)
      : null;
  const snapshotsObj =
    settingsObj?.snapshots &&
    typeof settingsObj.snapshots === 'object' &&
    !Array.isArray(settingsObj.snapshots)
      ? (settingsObj.snapshots as Record<string, unknown>)
      : null;
  if (snapshotsObj?.enabled === false) {
    return false;
  }
  return (
    user.userSettings?.metricSnapshotsEnabled === true ||
    snapshotsObj?.enabled === true
  );
}

function toSnapshotRecord(row: {
  id: string;
  userId: string;
  snapshotDay: string;
  version: number;
  score: number;
  totalCommits: number;
  totalPRs: number;
  totalIssues: number;
  totalReviews: number;
  totalStars: number;
  totalRepos: number;
  followers: number;
  streak: number;
  peakStreak: number;
  xp: number;
  rank: number;
  capturedAt: Date | string;
}): UserMetricSnapshotRecord {
  return {
    id: row.id,
    userId: row.userId,
    snapshotDay: row.snapshotDay,
    version: row.version,
    score: row.score,
    totalCommits: row.totalCommits,
    totalPRs: row.totalPRs,
    totalIssues: row.totalIssues,
    totalReviews: row.totalReviews,
    totalStars: row.totalStars,
    totalRepos: row.totalRepos,
    followers: row.followers,
    streak: row.streak,
    peakStreak: row.peakStreak,
    xp: row.xp,
    rank: row.rank,
    capturedAt:
      row.capturedAt instanceof Date
        ? row.capturedAt.toISOString()
        : String(row.capturedAt),
  };
}

function nonNegativeNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

@Injectable()
export class MetricSnapshotsService {
  private readonly logger = new Logger(MetricSnapshotsService.name);

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  async getOptInStatus(userId: string): Promise<{ enabled: boolean }> {
    const user = await this.prisma?.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        settings: true,
        userSettings: { select: { metricSnapshotsEnabled: true } },
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return { enabled: isMetricSnapshotsOptedIn(user) };
  }

  async setOptIn(
    userId: string,
    enabled: boolean,
  ): Promise<{ enabled: boolean }> {
    if (typeof enabled !== 'boolean') {
      throw new BadRequestException('enabled must be a boolean');
    }
    if (!this.prisma) {
      return { enabled };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, settings: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const prevSettings =
      user.settings &&
      typeof user.settings === 'object' &&
      !Array.isArray(user.settings)
        ? (user.settings as Record<string, unknown>)
        : {};
    const nextSettings = {
      ...prevSettings,
      snapshots: {
        ...(prevSettings.snapshots &&
        typeof prevSettings.snapshots === 'object' &&
        !Array.isArray(prevSettings.snapshots)
          ? (prevSettings.snapshots as Record<string, unknown>)
          : {}),
        enabled,
      },
    };

    await this.prisma.user.update({
      where: { id: userId },
      data: { settings: nextSettings as Prisma.InputJsonValue },
    });

    try {
      await this.prisma.userSettings.upsert({
        where: { userId },
        create: {
          userId,
          metricSnapshotsEnabled: enabled,
        },
        update: {
          metricSnapshotsEnabled: enabled,
        },
      });
    } catch {
      // Safe fallback if user_settings row/table is absent in isolated environments
    }

    return { enabled };
  }

  /**
   * Captures at most one versioned snapshot per UTC day per opted-in user.
   */
  async createDailySnapshot(
    userId: string,
    overrides?: Partial<MetricSnapshotValues>,
    now: Date = new Date(),
  ): Promise<{
    created: boolean;
    alreadyExistsToday: boolean;
    snapshot: UserMetricSnapshotRecord;
  }> {
    if (!this.prisma) {
      throw new BadRequestException('Database service unavailable');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        settings: true,
        userSettings: { select: { metricSnapshotsEnabled: true } },
        stats: true,
        rating: true,
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (!isMetricSnapshotsOptedIn(user)) {
      throw new ForbiddenException(
        'Periodic metric snapshots are opt-in. Enable snapshot tracking first.',
      );
    }

    const snapshotDay = toUtcSnapshotDay(now);
    const existing = await this.prisma.userMetricSnapshot.findUnique({
      where: {
        userId_snapshotDay: { userId, snapshotDay },
      },
    });
    if (existing) {
      return {
        created: false,
        alreadyExistsToday: true,
        snapshot: toSnapshotRecord(existing),
      };
    }

    const metrics = this.resolveCurrentMetricsFromUser(user, overrides);

    try {
      const created = await this.prisma.userMetricSnapshot.create({
        data: {
          userId,
          snapshotDay,
          version: SNAPSHOT_SCHEMA_VERSION,
          ...metrics,
          capturedAt: now,
        },
      });
      return {
        created: true,
        alreadyExistsToday: false,
        snapshot: toSnapshotRecord(created),
      };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'P2002') {
        const dup = await this.prisma.userMetricSnapshot.findUnique({
          where: { userId_snapshotDay: { userId, snapshotDay } },
        });
        if (dup) {
          return {
            created: false,
            alreadyExistsToday: true,
            snapshot: toSnapshotRecord(dup),
          };
        }
      }
      throw err;
    }
  }

  /**
   * Nightly periodic job collecting snapshots for opted-in users (max 1/day/user).
   */
  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async collectPeriodicSnapshots(
    now: Date = new Date(),
  ): Promise<{ created: number; skippedExisting: number }> {
    if (!this.prisma) {
      return { created: 0, skippedExisting: 0 };
    }
    const snapshotDay = toUtcSnapshotDay(now);
    const optedInUsers = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        isAnonymized: false,
        OR: [{ userSettings: { metricSnapshotsEnabled: true } }],
      },
      select: {
        id: true,
        stats: true,
        rating: true,
      },
      take: 500,
    });

    let created = 0;
    let skippedExisting = 0;
    for (const user of optedInUsers) {
      const existing = await this.prisma.userMetricSnapshot.findUnique({
        where: { userId_snapshotDay: { userId: user.id, snapshotDay } },
        select: { id: true },
      });
      if (existing) {
        skippedExisting += 1;
        continue;
      }
      const metrics = this.resolveCurrentMetricsFromUser(user);
      await this.prisma.userMetricSnapshot.create({
        data: {
          userId: user.id,
          snapshotDay,
          version: SNAPSHOT_SCHEMA_VERSION,
          ...metrics,
          capturedAt: now,
        },
      });
      created += 1;
    }

    this.logger.log(
      `Periodic metric snapshots (${snapshotDay}): created=${created}, skippedExisting=${skippedExisting}`,
    );
    return { created, skippedExisting };
  }

  async listSnapshots(
    userId: string,
    days?: number,
    now: Date = new Date(),
  ): Promise<UserMetricSnapshotRecord[]> {
    if (!this.prisma) return [];
    const windowDays =
      days !== undefined ? Math.min(365, Math.max(1, Math.floor(days))) : undefined;
    const cutoff = windowDays
      ? new Date(now.getTime() - windowDays * 86_400_000)
      : undefined;

    const rows = await this.prisma.userMetricSnapshot.findMany({
      where: {
        userId,
        ...(cutoff ? { capturedAt: { gte: cutoff } } : {}),
      },
      orderBy: { capturedAt: 'asc' },
    });

    return rows.map(toSnapshotRecord);
  }

  async compareWithPast(
    userId: string,
    days = 30,
    now: Date = new Date(),
  ): Promise<SnapshotComparisonResponse> {
    if (!this.prisma) {
      throw new BadRequestException('Database service unavailable');
    }
    const periodDays = Number.isFinite(days)
      ? Math.min(365, Math.max(1, Math.floor(days)))
      : 30;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        settings: true,
        userSettings: { select: { metricSnapshotsEnabled: true } },
        stats: true,
        rating: true,
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const enabled = isMetricSnapshotsOptedIn(user);
    const currentMetrics = this.resolveCurrentMetricsFromUser(user);

    const cutoff = new Date(now.getTime() - periodDays * 86_400_000);
    const allSnapshots = (
      await this.prisma.userMetricSnapshot.findMany({
        where: { userId },
        orderBy: { capturedAt: 'asc' },
      })
    ).map(toSnapshotRecord);

    const todayKey = toUtcSnapshotDay(now);
    const hasCapturedToday = allSnapshots.some(
      (s) => s.snapshotDay === todayKey,
    );

    const inWindow = allSnapshots.filter(
      (s) => new Date(s.capturedAt).getTime() >= cutoff.getTime(),
    );

    // Baseline is the earliest snapshot within the selected window, or if all snapshots
    // predate the cutoff, the most recent snapshot right before the cutoff.
    const beforeWindow = allSnapshots.filter(
      (s) => new Date(s.capturedAt).getTime() < cutoff.getTime(),
    );
    const baselineSnapshot =
      beforeWindow.length > 0
        ? beforeWindow[beforeWindow.length - 1]
        : (inWindow[0] ?? null);

    const latestSnapshot =
      allSnapshots.length > 0 ? allSnapshots[allSnapshots.length - 1] : null;

    const effectiveCurrent =
      user.stats || user.rating
        ? currentMetrics
        : latestSnapshot
          ? this.extractValues(latestSnapshot)
          : currentMetrics;

    const baselineValues = baselineSnapshot
      ? this.extractValues(baselineSnapshot)
      : effectiveCurrent;

    return {
      enabled,
      hasCapturedToday,
      periodDays,
      baselineSnapshot,
      latestSnapshot,
      currentMetrics: effectiveCurrent,
      deltas: computeMetricDeltas(effectiveCurrent, baselineValues),
      series: inWindow.length > 0 ? inWindow : baselineSnapshot ? [baselineSnapshot] : [],
    };
  }

  async deleteSnapshot(
    userId: string,
    snapshotId: string,
  ): Promise<{ deleted: true; id: string }> {
    if (!this.prisma) {
      throw new BadRequestException('Database service unavailable');
    }
    const existing = await this.prisma.userMetricSnapshot.findUnique({
      where: { id: snapshotId },
      select: { id: true, userId: true },
    });
    if (!existing || existing.userId !== userId) {
      throw new NotFoundException(`Snapshot ${snapshotId} not found`);
    }
    await this.prisma.userMetricSnapshot.delete({ where: { id: snapshotId } });
    return { deleted: true, id: snapshotId };
  }

  async deleteAllSnapshots(
    userId: string,
  ): Promise<{ deletedCount: number }> {
    if (!this.prisma) {
      throw new BadRequestException('Database service unavailable');
    }
    const result = await this.prisma.userMetricSnapshot.deleteMany({
      where: { userId },
    });
    return { deletedCount: result.count };
  }

  private resolveCurrentMetricsFromUser(
    user: {
      stats?: {
        totalCommits?: number;
        totalPRs?: number;
        totalIssues?: number;
        totalReviews?: number;
        totalStars?: number;
        totalRepos?: number;
        followers?: number;
        streak?: number;
        longestStreak?: number;
      } | null;
      rating?: {
        overall?: number;
        xp?: number;
        rank?: number;
      } | null;
    },
    overrides?: Partial<MetricSnapshotValues>,
  ): MetricSnapshotValues {
    const s = user.stats;
    const r = user.rating;
    return {
      score: Math.round(nonNegativeNumber(overrides?.score, r?.overall ?? 0) * 100) / 100,
      totalCommits: Math.floor(
        nonNegativeNumber(overrides?.totalCommits, s?.totalCommits ?? 0),
      ),
      totalPRs: Math.floor(
        nonNegativeNumber(overrides?.totalPRs, s?.totalPRs ?? 0),
      ),
      totalIssues: Math.floor(
        nonNegativeNumber(overrides?.totalIssues, s?.totalIssues ?? 0),
      ),
      totalReviews: Math.floor(
        nonNegativeNumber(overrides?.totalReviews, s?.totalReviews ?? 0),
      ),
      totalStars: Math.floor(
        nonNegativeNumber(overrides?.totalStars, s?.totalStars ?? 0),
      ),
      totalRepos: Math.floor(
        nonNegativeNumber(overrides?.totalRepos, s?.totalRepos ?? 0),
      ),
      followers: Math.floor(
        nonNegativeNumber(overrides?.followers, s?.followers ?? 0),
      ),
      streak: Math.floor(
        nonNegativeNumber(overrides?.streak, s?.streak ?? 0),
      ),
      peakStreak: Math.floor(
        nonNegativeNumber(overrides?.peakStreak, s?.longestStreak ?? s?.streak ?? 0),
      ),
      xp: Math.floor(nonNegativeNumber(overrides?.xp, r?.xp ?? 0)),
      rank: Math.floor(nonNegativeNumber(overrides?.rank, r?.rank ?? 0)),
    };
  }

  private extractValues(rec: UserMetricSnapshotRecord): MetricSnapshotValues {
    return {
      score: rec.score,
      totalCommits: rec.totalCommits,
      totalPRs: rec.totalPRs,
      totalIssues: rec.totalIssues,
      totalReviews: rec.totalReviews,
      totalStars: rec.totalStars,
      totalRepos: rec.totalRepos,
      followers: rec.followers,
      streak: rec.streak,
      peakStreak: rec.peakStreak,
      xp: rec.xp,
      rank: rec.rank,
    };
  }
}
