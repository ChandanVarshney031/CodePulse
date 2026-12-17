import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  MAX_NOTIFICATION_ATTEMPTS,
  type NotificationTypeValue,
} from './notification-outbox';

export interface NotificationOutboxRecord {
  id: string;
  userId: string;
  type: NotificationTypeValue;
  title: string;
  message: string;
  attempts: number;
}

export interface NotificationOutboxUpdateManyArgs {
  where?: {
    id?: string;
    status?: string;
    leaseToken?: string;
    attempts?: number | { gte: number };
    leaseExpiresAt?: { lte?: Date; gt?: Date } | null;
  };
  data: {
    status?: string;
    attempts?: number;
    nextAttemptAt?: Date;
    deliveredAt?: Date;
    lastError?: string | null;
    leaseToken?: string | null;
    leaseExpiresAt?: Date | null;
  };
}

export interface NotificationUpsertArgs {
  where: { id: string };
  create: {
    id: string;
    userId: string;
    type: NotificationTypeValue;
    title: string;
    message: string;
  };
  update: Record<string, never>;
}

interface NotificationOutboxTxAdapter {
  notificationOutbox: {
    updateMany(
      args: NotificationOutboxUpdateManyArgs,
    ): Promise<{ count: number }>;
  };
  notification: {
    upsert(args: NotificationUpsertArgs): Promise<unknown>;
  };
}

interface NotificationOutboxPrismaAdapter {
  notificationOutbox: {
    updateMany(
      args: NotificationOutboxUpdateManyArgs,
    ): Promise<{ count: number }>;
  };
  $queryRaw<T = NotificationOutboxRecord[]>(
    query: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<T>;
  $transaction<T>(
    fn: (tx: NotificationOutboxTxAdapter) => Promise<T>,
  ): Promise<T>;
}

@Injectable()
export class NotificationOutboxService {
  private readonly logger = new Logger(NotificationOutboxService.name);
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  private get db(): NotificationOutboxPrismaAdapter {
    return this.prisma;
  }

  @Interval(2000)
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.drain();
    } catch {
      this.logger.error(
        'Notification outbox batch failed; pending leases will be retried',
      );
    } finally {
      this.running = false;
    }
  }

  async drain(limit = 25, now = new Date()) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new Error('Batch limit must be 1–100');
    // A crash on the final lease must eventually reach a visible terminal state.
    await this.db.notificationOutbox.updateMany({
      where: {
        status: 'PROCESSING',
        leaseExpiresAt: { lte: now },
        attempts: { gte: MAX_NOTIFICATION_ATTEMPTS },
      },
      data: {
        status: 'FAILED',
        lastError: 'Final delivery lease expired',
        leaseToken: null,
        leaseExpiresAt: null,
      },
    });
    const token = randomUUID();
    const leaseExpiresAt = new Date(now.getTime() + 60_000);
    const rows = await this.db.$queryRaw<NotificationOutboxRecord[]>`
      WITH candidates AS (
        SELECT id FROM notification_outbox
        WHERE attempts < ${MAX_NOTIFICATION_ATTEMPTS} AND (
          (status = 'PENDING' AND "nextAttemptAt" <= ${now}) OR
          (status = 'PROCESSING' AND "leaseExpiresAt" <= ${now})
        )
        ORDER BY "createdAt", id
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE notification_outbox AS outbox
      SET status = 'PROCESSING', attempts = attempts + 1,
          "leaseToken" = ${token}, "leaseExpiresAt" = ${leaseExpiresAt}
      FROM candidates WHERE outbox.id = candidates.id
      RETURNING outbox.*
    `;
    let delivered = 0;
    for (const row of rows) {
      try {
        delivered += await this.db.$transaction(
          async (tx: NotificationOutboxTxAdapter) => {
            const claimed = await tx.notificationOutbox.updateMany({
              where: {
                id: row.id,
                status: 'PROCESSING',
                leaseToken: token,
                leaseExpiresAt: { gt: new Date() },
              },
              data: {
                status: 'DELIVERED',
                deliveredAt: new Date(),
                leaseToken: null,
                leaseExpiresAt: null,
                lastError: null,
              },
            });
            if (claimed.count !== 1) return 0;
            // Outbox ID is the inbox primary key. Empty update preserves isRead
            // and the original inbox payload on every replay/repair.
            await tx.notification.upsert({
              where: { id: row.id },
              create: {
                id: row.id,
                userId: row.userId,
                type: row.type,
                title: row.title,
                message: row.message,
              },
              update: {},
            });
            return 1;
          },
        );
      } catch {
        await this.db.notificationOutbox.updateMany({
          where: { id: row.id, status: 'PROCESSING', leaseToken: token },
          data: {
            status:
              row.attempts >= MAX_NOTIFICATION_ATTEMPTS ? 'FAILED' : 'PENDING',
            nextAttemptAt: new Date(
              Date.now() + Math.min(300_000, 1000 * 2 ** row.attempts),
            ),
            lastError: 'Inbox projection failed',
            leaseToken: null,
            leaseExpiresAt: null,
          },
        });
      }
    }
    return { claimed: rows.length, delivered };
  }

  /** Operator-only repair; the durable event and inbox deduplication key remain. */
  async retryFailed(id: string) {
    if (!id || id.length > 100) throw new Error('Invalid outbox ID');
    return this.db.notificationOutbox.updateMany({
      where: { id, status: 'FAILED' },
      data: {
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
      },
    });
  }
}
