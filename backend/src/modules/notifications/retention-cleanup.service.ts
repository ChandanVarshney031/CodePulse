import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';

/** Default retention for read notifications in days. */
export const DEFAULT_NOTIFICATION_RETENTION_DAYS = 30;
/** Default retention for activity rows in days. */
export const DEFAULT_ACTIVITY_RETENTION_DAYS = 90;
/** Default batch size per delete query to avoid long table locks. */
export const DEFAULT_RETENTION_BATCH_SIZE = 500;
/** Default max batches per job execution. */
export const DEFAULT_RETENTION_MAX_BATCHES = 100;

const MS_PER_DAY = 86_400_000;

export interface RetentionCleanupOptions {
  now?: Date;
  notificationRetentionDays?: number;
  activityRetentionDays?: number;
  batchSize?: number;
  maxBatches?: number;
  dryRun?: boolean;
}

export interface RetentionCleanupSummary {
  dryRun: boolean;
  notificationCutoff: Date;
  activityCutoff: Date;
  notificationsDeleted: number;
  activitiesDeleted: number;
  notificationsEligible: number;
  activitiesEligible: number;
  notificationBatches: number;
  activityBatches: number;
}

interface RetentionDelegate {
  count(args: { where: Record<string, unknown> }): Promise<number>;
  findMany(args: {
    where: Record<string, unknown>;
    select: { id: true };
    orderBy: Array<Record<string, 'asc' | 'desc'>>;
    take: number;
  }): Promise<Array<{ id: string }>>;
  deleteMany(args: {
    where: Record<string, unknown>;
  }): Promise<{ count: number }>;
}

function parsePositiveInt(
  raw: unknown,
  fallback: number,
  name: string,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}`);
  }
  return num;
}

function parseBooleanFlag(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') {
      return false;
    }
  }
  return fallback;
}

@Injectable()
export class RetentionCleanupService {
  private readonly logger = new Logger(RetentionCleanupService.name);
  private isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private getConfig(key: string): string | undefined {
    const fromService = this.configService?.get<string>(key);
    return fromService !== undefined ? fromService : process.env[key];
  }

  /**
   * Scheduled cron: Every day at 03:00 UTC (0 3 * * *).
   */
  @Cron('0 3 * * *', { name: 'retention-cleanup', timeZone: 'UTC' })
  async handleScheduledCleanup(): Promise<RetentionCleanupSummary | undefined> {
    if (
      this.getConfig('CI_SMOKE_BOOT') === 'true' ||
      this.getConfig('RETENTION_CLEANUP_ENABLED') === 'false'
    ) {
      return undefined;
    }
    return this.runCleanup();
  }

  /**
   * Prunes read notifications and activities older than configured retention periods
   * in bounded batches. Unread notifications are never deleted.
   */
  async runCleanup(
    options?: RetentionCleanupOptions,
  ): Promise<RetentionCleanupSummary> {
    const now = options?.now ?? new Date();
    const notificationRetentionDays = parsePositiveInt(
      options?.notificationRetentionDays ??
        this.getConfig('NOTIFICATION_RETENTION_DAYS'),
      DEFAULT_NOTIFICATION_RETENTION_DAYS,
      'NOTIFICATION_RETENTION_DAYS',
    );
    const activityRetentionDays = parsePositiveInt(
      options?.activityRetentionDays ??
        this.getConfig('ACTIVITY_RETENTION_DAYS'),
      DEFAULT_ACTIVITY_RETENTION_DAYS,
      'ACTIVITY_RETENTION_DAYS',
    );
    const batchSize = parsePositiveInt(
      options?.batchSize ?? this.getConfig('RETENTION_CLEANUP_BATCH_SIZE'),
      DEFAULT_RETENTION_BATCH_SIZE,
      'RETENTION_CLEANUP_BATCH_SIZE',
      10_000,
    );
    const maxBatches = parsePositiveInt(
      options?.maxBatches ?? this.getConfig('RETENTION_CLEANUP_MAX_BATCHES'),
      DEFAULT_RETENTION_MAX_BATCHES,
      'RETENTION_CLEANUP_MAX_BATCHES',
    );
    const dryRun = parseBooleanFlag(
      options?.dryRun ?? this.getConfig('RETENTION_CLEANUP_DRY_RUN'),
      false,
    );

    const notificationCutoff = new Date(
      now.getTime() - notificationRetentionDays * MS_PER_DAY,
    );
    const activityCutoff = new Date(
      now.getTime() - activityRetentionDays * MS_PER_DAY,
    );

    if (this.isRunning) {
      this.logger.warn(
        'Retention cleanup job is already running; skipping overlapping trigger.',
      );
      return {
        dryRun,
        notificationCutoff,
        activityCutoff,
        notificationsDeleted: 0,
        activitiesDeleted: 0,
        notificationsEligible: 0,
        activitiesEligible: 0,
        notificationBatches: 0,
        activityBatches: 0,
      };
    }

    this.isRunning = true;
    try {
      const notificationWhere = {
        isRead: true,
        createdAt: { lt: notificationCutoff },
      };
      const activityWhere = {
        createdAt: { lt: activityCutoff },
      };

      const prismaAny = this.prisma as unknown as {
        notification: RetentionDelegate;
        activity: RetentionDelegate;
      };

      const notificationsResult = await this.pruneTableInBatches(
        prismaAny.notification,
        notificationWhere,
        { batchSize, maxBatches, dryRun },
      );

      const activitiesResult = await this.pruneTableInBatches(
        prismaAny.activity,
        activityWhere,
        { batchSize, maxBatches, dryRun },
      );

      if (dryRun) {
        this.logger.log(
          `[DRY-RUN] Retention cleanup eligible rows — read notifications (< ${notificationCutoff.toISOString()}): ${notificationsResult.eligible} (${notificationsResult.batches} batch(es)); activities (< ${activityCutoff.toISOString()}): ${activitiesResult.eligible} (${activitiesResult.batches} batch(es)).`,
        );
      } else {
        this.logger.log(
          `Retention cleanup complete — deleted ${notificationsResult.deleted} read notification(s) across ${notificationsResult.batches} batch(es) (< ${notificationCutoff.toISOString()}) and ${activitiesResult.deleted} activity row(s) across ${activitiesResult.batches} batch(es) (< ${activityCutoff.toISOString()}).`,
        );
      }

      return {
        dryRun,
        notificationCutoff,
        activityCutoff,
        notificationsDeleted: notificationsResult.deleted,
        activitiesDeleted: activitiesResult.deleted,
        notificationsEligible: notificationsResult.eligible,
        activitiesEligible: activitiesResult.eligible,
        notificationBatches: notificationsResult.batches,
        activityBatches: activitiesResult.batches,
      };
    } finally {
      this.isRunning = false;
    }
  }

  private async pruneTableInBatches(
    delegate: RetentionDelegate,
    where: Record<string, unknown>,
    params: { batchSize: number; maxBatches: number; dryRun: boolean },
  ): Promise<{ deleted: number; eligible: number; batches: number }> {
    if (params.dryRun) {
      const eligible = await delegate.count({ where });
      const batches =
        eligible === 0 ? 0 : Math.ceil(eligible / params.batchSize);
      return { deleted: 0, eligible, batches };
    }

    let deleted = 0;
    let batches = 0;

    while (batches < params.maxBatches) {
      const candidates = await delegate.findMany({
        where,
        select: { id: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: params.batchSize,
      });

      if (!candidates || candidates.length === 0) {
        break;
      }

      const ids = candidates.map((row) => row.id);
      const res = await delegate.deleteMany({
        where: {
          ...where,
          id: { in: ids },
        },
      });

      deleted += res.count;
      batches++;

      if (candidates.length < params.batchSize || res.count === 0) {
        break;
      }
    }

    return { deleted, eligible: deleted, batches };
  }
}
