import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';

export interface RetentionCleanupOptions {
  /** Number of days to retain activities before deletion (default: 90). */
  activityRetentionDays?: number;
  /** Number of days to retain read notifications before deletion (default: 30). */
  notificationRetentionDays?: number;
  /** Maximum rows deleted per batch query (default: 500). */
  batchSize?: number;
  /** When true, counts eligible rows without deleting any records. */
  dryRun?: boolean;
  /** Reference timestamp for deterministic cutoff calculation (default: new Date()). */
  now?: Date;
}

export interface RetentionCleanupResult {
  dryRun: boolean;
  activityCutoff: Date;
  notificationCutoff: Date;
  activitiesDeleted: number;
  notificationsDeleted: number;
}

const DEFAULT_ACTIVITY_RETENTION_DAYS = 90;
const DEFAULT_NOTIFICATION_RETENTION_DAYS = 30;
const DEFAULT_BATCH_SIZE = 500;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

@Injectable()
export class RetentionCleanupService {
  private readonly logger = new Logger(RetentionCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async handleScheduledCleanup(): Promise<RetentionCleanupResult> {
    const dryRun = process.env.RETENTION_DRY_RUN === 'true';
    return this.runCleanup({ dryRun });
  }

  async runCleanup(
    options: RetentionCleanupOptions = {},
  ): Promise<RetentionCleanupResult> {
    const now = options.now ?? new Date();
    const activityRetentionDays =
      options.activityRetentionDays ??
      parsePositiveInt(
        process.env.ACTIVITY_RETENTION_DAYS,
        DEFAULT_ACTIVITY_RETENTION_DAYS,
      );
    const notificationRetentionDays =
      options.notificationRetentionDays ??
      parsePositiveInt(
        process.env.NOTIFICATION_RETENTION_DAYS,
        DEFAULT_NOTIFICATION_RETENTION_DAYS,
      );
    const batchSize =
      options.batchSize ??
      parsePositiveInt(process.env.RETENTION_BATCH_SIZE, DEFAULT_BATCH_SIZE);
    const dryRun = Boolean(options.dryRun);

    const activityCutoff = new Date(
      now.getTime() - activityRetentionDays * MS_PER_DAY,
    );
    const notificationCutoff = new Date(
      now.getTime() - notificationRetentionDays * MS_PER_DAY,
    );

    const activitiesDeleted = await this.cleanupActivities(
      activityCutoff,
      batchSize,
      dryRun,
    );
    const notificationsDeleted = await this.cleanupReadNotifications(
      notificationCutoff,
      batchSize,
      dryRun,
    );

    this.logger.log(
      `Retention cleanup ${dryRun ? '(dry-run) ' : ''}complete: activities=${activitiesDeleted}, readNotifications=${notificationsDeleted}`,
    );

    return {
      dryRun,
      activityCutoff,
      notificationCutoff,
      activitiesDeleted,
      notificationsDeleted,
    };
  }

  private async cleanupActivities(
    cutoff: Date,
    batchSize: number,
    dryRun: boolean,
  ): Promise<number> {
    if (dryRun) {
      return this.prisma.activity.count({
        where: { createdAt: { lt: cutoff } },
      });
    }

    let totalDeleted = 0;
    while (true) {
      const batch = await this.prisma.activity.findMany({
        where: { createdAt: { lt: cutoff } },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
        take: batchSize,
      });

      if (batch.length === 0) break;

      const deleted = await this.prisma.activity.deleteMany({
        where: { id: { in: batch.map((row) => row.id) } },
      });
      totalDeleted += deleted.count;

      if (batch.length < batchSize) break;
    }
    return totalDeleted;
  }

  private async cleanupReadNotifications(
    cutoff: Date,
    batchSize: number,
    dryRun: boolean,
  ): Promise<number> {
    const where = {
      isRead: true,
      createdAt: { lt: cutoff },
    };

    if (dryRun) {
      return this.prisma.notification.count({ where });
    }

    let totalDeleted = 0;
    while (true) {
      const batch = await this.prisma.notification.findMany({
        where,
        select: { id: true },
        orderBy: { createdAt: 'asc' },
        take: batchSize,
      });

      if (batch.length === 0) break;

      const deleted = await this.prisma.notification.deleteMany({
        where: {
          id: { in: batch.map((row) => row.id) },
          isRead: true,
        },
      });
      totalDeleted += deleted.count;

      if (batch.length < batchSize) break;
    }
    return totalDeleted;
  }
}
