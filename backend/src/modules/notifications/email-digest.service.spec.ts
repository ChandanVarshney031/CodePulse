import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { verifyDigestUnsubscribeToken } from '../settings/digest-unsubscribe-token';
import { DigestMailService } from './digest-mail.service';
import {
  EmailDigestService,
  getIsoWeekKey,
} from './email-digest.service';

interface MockUserRow {
  id: string;
  username: string;
  name?: string | null;
  email: string | null;
  deletedAt?: Date | null;
  isAnonymized?: boolean;
  settings: Record<string, unknown> | null;
  userSettings: { weeklyDigest: boolean; emailAlerts?: boolean } | null;
}

interface MockDeliveryRow {
  id: string;
  userId: string;
  weekKey: string;
  status: string;
  attempts: number;
  xpGained: number;
  rankCurrent: number | null;
  rankDelta: number;
  challengesCompleted: number;
  lastError: string | null;
  sentAt: Date | null;
}

function createDigestHarness(initialUsers: MockUserRow[]) {
  const users = new Map<string, MockUserRow>(
    initialUsers.map((u) => [u.id, structuredClone(u)]),
  );
  const deliveries = new Map<string, MockDeliveryRow>();
  const xpByUser = new Map<string, number>();
  const ratingsByUser = new Map<
    string,
    { xp: number; level: number; rank: number }
  >();
  const completedChallengesByUser = new Map<
    string,
    Array<{ challenge: { title: string } }>
  >();
  const activitiesByUser = new Map<string, Array<{ type: string }>>();
  const activeQuestByUser = new Map<
    string,
    { progress: number; challenge: { title: string; target: number } }
  >();
  const prevHistoryByUser = new Map<string, { xp: number }>();

  const keyFor = (userId: string, weekKey: string) => `${userId}:${weekKey}`;

  const prisma = {
    user: {
      findMany: jest.fn(async (args?: any) => {
        let list = Array.from(users.values())
          .filter((u) => !u.deletedAt && !u.isAnonymized && u.email !== null)
          .sort((a, b) => a.id.localeCompare(b.id));
        if (args?.cursor?.id) {
          const idx = list.findIndex((u) => u.id === args.cursor.id);
          list = idx >= 0 ? list.slice(idx + (args.skip ?? 0)) : [];
        }
        if (typeof args?.take === 'number') {
          list = list.slice(0, args.take);
        }
        return list.map((u) => structuredClone(u));
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const found = users.get(where.id);
        return found ? structuredClone(found) : null;
      }),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { settings: Record<string, unknown> };
        }) => {
          const existing = users.get(where.id);
          if (!existing) throw new Error('User not found');
          existing.settings = data.settings;
          return { settings: structuredClone(data.settings) };
        },
      ),
    },
    userSettings: {
      upsert: jest.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { userId: string };
          create: { weeklyDigest: boolean; emailAlerts?: boolean };
          update: { weeklyDigest?: boolean; emailAlerts?: boolean };
        }) => {
          const existing = users.get(where.userId);
          if (existing) {
            existing.userSettings = existing.userSettings
              ? {
                  weeklyDigest:
                    update.weeklyDigest ?? existing.userSettings.weeklyDigest,
                  emailAlerts:
                    update.emailAlerts ?? existing.userSettings.emailAlerts,
                }
              : {
                  weeklyDigest: create.weeklyDigest,
                  emailAlerts: create.emailAlerts,
                };
          }
          return existing?.userSettings;
        },
      ),
    },
    weeklyDigestDelivery: {
      findUnique: jest.fn(
        async ({
          where,
        }: {
          where: { userId_weekKey: { userId: string; weekKey: string } };
        }) => {
          const row = deliveries.get(
            keyFor(where.userId_weekKey.userId, where.userId_weekKey.weekKey),
          );
          return row ? { ...row } : null;
        },
      ),
      findFirst: jest.fn(async ({ where }: any) => {
        const list = Array.from(deliveries.values()).filter((row) => {
          if (where.userId && row.userId !== where.userId) return false;
          if (where.status && row.status !== where.status) return false;
          if (where.weekKey?.not && row.weekKey === where.weekKey.not)
            return false;
          if (
            where.rankCurrent?.gt !== undefined &&
            (row.rankCurrent === null || row.rankCurrent <= where.rankCurrent.gt)
          ) {
            return false;
          }
          if (
            where.sentAt?.gt &&
            (!row.sentAt || row.sentAt <= where.sentAt.gt)
          ) {
            return false;
          }
          return true;
        });
        list.sort(
          (a, b) => (b.sentAt?.getTime() ?? 0) - (a.sentAt?.getTime() ?? 0),
        );
        return list[0] ? { ...list[0] } : null;
      }),
      upsert: jest.fn(
        async ({
          where,
          create,
        }: {
          where: { userId_weekKey: { userId: string; weekKey: string } };
          create: Partial<MockDeliveryRow>;
        }) => {
          const k = keyFor(
            where.userId_weekKey.userId,
            where.userId_weekKey.weekKey,
          );
          if (!deliveries.has(k)) {
            deliveries.set(k, {
              id: `deliv-${deliveries.size + 1}`,
              userId: where.userId_weekKey.userId,
              weekKey: where.userId_weekKey.weekKey,
              status: create.status ?? 'PENDING',
              attempts: create.attempts ?? 0,
              xpGained: 0,
              rankCurrent: null,
              rankDelta: 0,
              challengesCompleted: 0,
              lastError: null,
              sentAt: null,
            });
          }
          return { ...deliveries.get(k)! };
        },
      ),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const row of deliveries.values()) {
          if (where.userId && row.userId !== where.userId) continue;
          if (where.weekKey && row.weekKey !== where.weekKey) continue;
          if (
            where.status?.in &&
            !where.status.in.includes(row.status)
          ) {
            continue;
          }
          if (typeof where.status === 'string' && row.status !== where.status) {
            continue;
          }
          if (data.status !== undefined) row.status = data.status;
          if (data.sentAt !== undefined) row.sentAt = data.sentAt;
          if (data.xpGained !== undefined) row.xpGained = data.xpGained;
          if (data.rankCurrent !== undefined) row.rankCurrent = data.rankCurrent;
          if (data.rankDelta !== undefined) row.rankDelta = data.rankDelta;
          if (data.challengesCompleted !== undefined) {
            row.challengesCompleted = data.challengesCompleted;
          }
          if (data.lastError !== undefined) row.lastError = data.lastError;
          if (data.attempts?.increment) {
            row.attempts += data.attempts.increment;
          }
          count++;
        }
        return { count };
      }),
    },
    xpTransaction: {
      aggregate: jest.fn(async ({ where }: any) => ({
        _sum: { amount: xpByUser.get(where.userId) ?? 0 },
      })),
    },
    developerRating: {
      findUnique: jest.fn(async ({ where }: any) => {
        return ratingsByUser.get(where.userId) ?? null;
      }),
      count: jest.fn(async ({ where }: any) => {
        const gtXp = where?.xp?.gt ?? 0;
        let ahead = 0;
        for (const r of ratingsByUser.values()) {
          if (r.xp > gtXp) ahead++;
        }
        return ahead;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        const excludeId = where?.userId?.not;
        for (const [uid, r] of ratingsByUser.entries()) {
          if (uid === excludeId) continue;
          const u = users.get(uid);
          if (!u) continue;
          if (where?.xp?.gte !== undefined && r.xp >= where.xp.gte) {
            return { xp: r.xp, user: { username: u.username } };
          }
          if (where?.xp?.lte !== undefined && r.xp <= where.xp.lte) {
            return { xp: r.xp, user: { username: u.username } };
          }
        }
        return null;
      }),
    },
    developerProfileHistory: {
      findFirst: jest.fn(async ({ where }: any) => {
        return prevHistoryByUser.get(where.userId) ?? null;
      }),
    },
    userChallenge: {
      findMany: jest.fn(async ({ where }: any) => {
        return completedChallengesByUser.get(where.userId) ?? [];
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        return activeQuestByUser.get(where.userId) ?? null;
      }),
    },
    activity: {
      findMany: jest.fn(async ({ where }: any) => {
        return activitiesByUser.get(where.userId) ?? [];
      }),
    },
  };

  const configMap: Record<string, string> = {
    DIGEST_UNSUBSCRIBE_SECRET: 'digest-test-secret-123',
    API_URL: 'http://localhost:3001',
    APP_URL: 'http://localhost:3000',
    SMTP_HOST: 'localhost',
    SMTP_PORT: '1025',
    MAIL_FROM: 'CodePulse <noreply@codepulse.local>',
  };
  const configService = {
    get: jest.fn((key: string) => configMap[key]),
  };

  const settingsService = new SettingsService(
    prisma as unknown as PrismaService,
    configService as unknown as ConfigService,
  );
  const mailService = {
    sendMail: jest.fn().mockResolvedValue({ messageId: '<msg-1@mailpit>' }),
  };

  const service = new EmailDigestService(
    prisma as unknown as PrismaService,
    configService as unknown as ConfigService,
    settingsService,
    mailService as unknown as DigestMailService,
  );

  return {
    prisma,
    users,
    deliveries,
    xpByUser,
    ratingsByUser,
    completedChallengesByUser,
    activitiesByUser,
    activeQuestByUser,
    prevHistoryByUser,
    configMap,
    configService,
    settingsService,
    mailService,
    service,
  };
}

describe('EmailDigestService', () => {
  it('computes digest content from stored XP, rank change, challenges completed, and signed unsubscribe link', async () => {
    const h = createDigestHarness([
      {
        id: 'u1',
        username: 'alice_dev',
        name: 'Alice <Script>',
        email: 'alice@example.com',
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
      {
        id: 'u2',
        username: 'rival_bob',
        name: 'Bob',
        email: 'bob@example.com',
        settings: null,
        userSettings: null,
      },
    ]);

    h.xpByUser.set('u1', 450);
    h.ratingsByUser.set('u1', { xp: 2450, level: 8, rank: 12 });
    h.ratingsByUser.set('u2', { xp: 2600, level: 9, rank: 10 });
    h.deliveries.set('u1:2026-W50', {
      id: 'prev-1',
      userId: 'u1',
      weekKey: '2026-W50',
      status: 'SENT',
      attempts: 1,
      xpGained: 200,
      rankCurrent: 17,
      rankDelta: 1,
      challengesCompleted: 1,
      lastError: null,
      sentAt: new Date('2026-12-06T08:00:00Z'),
    });
    h.completedChallengesByUser.set('u1', [
      { challenge: { title: 'Zero-Downtime Migration' } },
      { challenge: { title: 'Fix <Auth> Edge Case' } },
    ]);
    h.activitiesByUser.set('u1', [
      { type: 'COMMIT' },
      { type: 'COMMIT' },
      { type: 'PULL_REQUEST' },
      { type: 'STAR' },
    ]);
    h.activeQuestByUser.set('u1', {
      progress: 3,
      challenge: { title: 'Merge 5 PRs', target: 5 },
    });

    const summary = await h.service.processWeeklyDigests({
      now: new Date('2026-12-13T08:00:00Z'),
      weekKey: '2026-W51',
      retryBaseDelayMs: 0,
    });

    expect(summary).toEqual({
      weekKey: '2026-W51',
      sent: 1,
      failed: 0,
      skipped: 1,
    });
    expect(h.mailService.sendMail).toHaveBeenCalledTimes(1);

    const sentMessage = h.mailService.sendMail.mock.calls[0][0];
    expect(sentMessage.to).toBe('alice@example.com');
    expect(sentMessage.subject).toContain('2026-W51');
    expect(sentMessage.html).toContain('+450');
    expect(sentMessage.html).toContain('▲ 5 positions');
    expect(sentMessage.html).toContain('#12');
    expect(sentMessage.html).toContain('Zero-Downtime Migration');
    expect(sentMessage.html).toContain('Alice &lt;Script&gt;');
    expect(sentMessage.html).not.toContain('Fix <Auth>');
    expect(sentMessage.html).toContain('Fix &lt;Auth&gt; Edge Case');
    expect(sentMessage.text).toContain('XP Gained: +450 XP');
    expect(sentMessage.text).toContain('Rank: #12 (▲ 5 positions)');
    expect(sentMessage.text).toContain('Challenges Completed: 2');

    // Verify List-Unsubscribe header and signed token embedded in URL
    const unsubHeader = sentMessage.headers['List-Unsubscribe'];
    const match = unsubHeader.match(/token=([^&>]+)/);
    expect(match).not.toBeNull();
    const token = decodeURIComponent(match![1]);
    const verified = verifyDigestUnsubscribeToken(
      token,
      'digest-test-secret-123',
    );
    expect(verified.sub).toBe('u1');
    expect(verified.type).toBe('weekly_digest');
  });

  it('sends only to opted-in users and immediately honors one-click opt-out', async () => {
    const h = createDigestHarness([
      {
        id: 'opted-in',
        username: 'in_user',
        email: 'in@example.com',
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
      {
        id: 'opted-out',
        username: 'out_user',
        email: 'out@example.com',
        settings: { notifications: { weeklyDigest: false } },
        userSettings: { weeklyDigest: false },
      },
      {
        id: 'never-set',
        username: 'default_user',
        email: 'default@example.com',
        settings: null,
        userSettings: null,
      },
      {
        id: 'no-email',
        username: 'no_mail',
        email: null,
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
    ]);

    const first = await h.service.processWeeklyDigests({
      now: new Date('2026-12-13T08:00:00Z'),
      weekKey: '2026-W50',
      retryBaseDelayMs: 0,
    });
    expect(first).toEqual({
      weekKey: '2026-W50',
      sent: 1,
      failed: 0,
      skipped: 2, // opted-out + never-set (no-email excluded by query)
    });
    expect(h.mailService.sendMail).toHaveBeenCalledTimes(1);
    expect(h.mailService.sendMail.mock.calls[0][0].to).toBe('in@example.com');

    // User clicks the signed unsubscribe link from the email
    const listUnsub = h.mailService.sendMail.mock.calls[0][0].headers[
      'List-Unsubscribe'
    ] as string;
    const token = decodeURIComponent(listUnsub.match(/token=([^&>]+)/)![1]);
    await h.settingsService.unsubscribeWithToken(token);

    // Next week's run immediately respects opt-out
    const second = await h.service.processWeeklyDigests({
      now: new Date('2026-12-20T08:00:00Z'),
      weekKey: '2026-W51',
      retryBaseDelayMs: 0,
    });
    expect(second).toEqual({
      weekKey: '2026-W51',
      sent: 0,
      failed: 0,
      skipped: 3,
    });
    expect(h.mailService.sendMail).toHaveBeenCalledTimes(1);
  });

  it('prevents duplicate digests in the same week, enforces per-user cooldowns, and paginates beyond 1 batch', async () => {
    const h = createDigestHarness([
      {
        id: 'u1',
        username: 'u1',
        email: 'u1@example.com',
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
      {
        id: 'u2',
        username: 'u2',
        email: 'u2@example.com',
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
      {
        id: 'u3',
        username: 'u3',
        email: 'u3@example.com',
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
    ]);

    const run1 = await h.service.processWeeklyDigests({
      now: new Date('2026-12-13T08:00:00Z'),
      weekKey: '2026-W51',
      batchSize: 2,
      retryBaseDelayMs: 0,
    });
    expect(run1).toEqual({ weekKey: '2026-W51', sent: 3, failed: 0, skipped: 0 });
    expect(h.mailService.sendMail).toHaveBeenCalledTimes(3);

    // Re-running the same week is completely idempotent
    const run2 = await h.service.processWeeklyDigests({
      now: new Date('2026-12-13T09:00:00Z'),
      weekKey: '2026-W51',
      batchSize: 2,
      retryBaseDelayMs: 0,
    });
    expect(run2).toEqual({ weekKey: '2026-W51', sent: 0, failed: 0, skipped: 3 });
    expect(h.mailService.sendMail).toHaveBeenCalledTimes(3);

    // Even if triggered with a different weekKey within the per-user cooldown window, users are rate-limited
    const runCooldown = await h.service.processWeeklyDigests({
      now: new Date('2026-12-14T08:00:00Z'),
      weekKey: '2026-W52',
      minSendIntervalMs: 6 * 24 * 60 * 60 * 1000,
      retryBaseDelayMs: 0,
    });
    expect(runCooldown).toEqual({
      weekKey: '2026-W52',
      sent: 0,
      failed: 0,
      skipped: 3,
    });
    expect(h.mailService.sendMail).toHaveBeenCalledTimes(3);
  });

  it('retries transient SMTP failures and recovers failed users on retry without duplicating sent users', async () => {
    const h = createDigestHarness([
      {
        id: 'u1',
        username: 'u1',
        email: 'u1@example.com',
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
      {
        id: 'u2',
        username: 'u2',
        email: 'u2@example.com',
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
    ]);

    // u1 succeeds on 2nd attempt (1 transient failure), u2 fails all 2 attempts in run 1
    h.mailService.sendMail
      .mockRejectedValueOnce(new Error('ETIMEDOUT Mailpit transient'))
      .mockResolvedValueOnce({ messageId: '<u1-ok>' })
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const run1 = await h.service.processWeeklyDigests({
      now: new Date('2026-12-13T08:00:00Z'),
      weekKey: '2026-W51',
      maxRetries: 2,
      retryBaseDelayMs: 0,
    });
    expect(run1).toEqual({ weekKey: '2026-W51', sent: 1, failed: 1, skipped: 0 });
    expect(h.deliveries.get('u1:2026-W51')?.status).toBe('SENT');
    expect(h.deliveries.get('u1:2026-W51')?.attempts).toBe(2);
    expect(h.deliveries.get('u2:2026-W51')?.status).toBe('FAILED');
    expect(h.deliveries.get('u2:2026-W51')?.attempts).toBe(2);

    // Run 2 in the same week skips u1 (already SENT) and retries u2 -> succeeds
    h.mailService.sendMail.mockResolvedValueOnce({ messageId: '<u2-ok>' });
    const run2 = await h.service.processWeeklyDigests({
      now: new Date('2026-12-13T08:15:00Z'),
      weekKey: '2026-W51',
      maxRetries: 2,
      retryBaseDelayMs: 0,
    });
    expect(run2).toEqual({ weekKey: '2026-W51', sent: 1, failed: 0, skipped: 1 });
    expect(h.deliveries.get('u2:2026-W51')?.status).toBe('SENT');
    expect(h.mailService.sendMail).toHaveBeenCalledTimes(5);
  });

  it('does not retry permanent SMTP 550 errors', async () => {
    const h = createDigestHarness([
      {
        id: 'u1',
        username: 'u1',
        email: 'bounce@example.com',
        settings: { notifications: { weeklyDigest: true } },
        userSettings: { weeklyDigest: true },
      },
    ]);

    const bounceError = Object.assign(new Error('550 User unknown'), {
      responseCode: 550,
    });
    h.mailService.sendMail.mockRejectedValueOnce(bounceError);

    const run = await h.service.processWeeklyDigests({
      now: new Date('2026-12-13T08:00:00Z'),
      weekKey: '2026-W51',
      maxRetries: 3,
      retryBaseDelayMs: 0,
    });

    expect(run).toEqual({ weekKey: '2026-W51', sent: 0, failed: 1, skipped: 0 });
    expect(h.mailService.sendMail).toHaveBeenCalledTimes(1);
    expect(h.deliveries.get('u1:2026-W51')?.status).toBe('FAILED');
    expect(h.deliveries.get('u1:2026-W51')?.attempts).toBe(1);
  });

  it('computes ISO week keys deterministically and resolves Mailpit config by default', () => {
    expect(getIsoWeekKey(new Date('2026-12-13T08:00:00Z'))).toBe('2026-W50');
    expect(getIsoWeekKey(new Date('2026-12-14T00:00:00Z'))).toBe('2026-W51');

    const emptyConfig = { get: jest.fn(() => undefined) };
    const mailService = new DigestMailService(
      emptyConfig as unknown as ConfigService,
    );
    expect(mailService.resolveSmtpConfig()).toEqual({
      host: 'localhost',
      port: 1025,
      secure: false,
      from: 'CodePulse <noreply@codepulse.local>',
      user: undefined,
      password: undefined,
    });
  });
});
