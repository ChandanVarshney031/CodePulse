import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import {
  renderWeeklyDigestHtml,
  renderWeeklyDigestText,
  type WeeklyDigestData,
} from '../../../templates/weekly-digest';
import {
  isWeeklyDigestOptedIn,
  SettingsService,
} from '../settings/settings.service';
import {
  resolveDigestUnsubscribeSecret,
  signDigestUnsubscribeToken,
} from '../settings/digest-unsubscribe-token';
import { DigestMailService } from './digest-mail.service';

export interface ProcessWeeklyDigestsOptions {
  now?: Date;
  weekKey?: string;
  batchSize?: number;
  maxUsersPerRun?: number;
  maxRetries?: number;
  maxWeeklyAttempts?: number;
  retryBaseDelayMs?: number;
  minSendIntervalMs?: number;
}

export interface ProcessWeeklyDigestsSummary {
  weekKey: string;
  sent: number;
  failed: number;
  skipped: number;
}

export interface CompileDigestOptions {
  windowStart?: Date;
  windowEnd?: Date;
  weekKey?: string;
}

const DEFAULT_BATCH_SIZE = 100;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_MAX_WEEKLY_ATTEMPTS = 5;
const DEFAULT_RETRY_BASE_DELAY_MS = 500;
const DEFAULT_MIN_SEND_INTERVAL_MS = 6 * 24 * 60 * 60 * 1000;
const PERMANENT_SMTP_CODES = new Set([550, 551, 552, 553, 554]);

/**
 * Computes the UTC ISO-8601 week key (e.g. "2026-W51") for idempotent weekly delivery.
 */
export function getIsoWeekKey(date: Date = new Date()): string {
  const utc = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function isPermanentSmtpError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { responseCode?: unknown }).responseCode;
  return typeof code === 'number' && PERMANENT_SMTP_CODES.has(code);
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class EmailDigestService {
  private readonly logger = new Logger(EmailDigestService.name);
  private isRunning = false;
  private readonly fallbackSentKeys = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly settingsService?: SettingsService,
    @Optional() private readonly mailService?: DigestMailService,
  ) {}

  private getConfig(key: string): string | undefined {
    const fromService = this.configService?.get<string>(key);
    return fromService !== undefined ? fromService : process.env[key];
  }

  private getMailer(): DigestMailService {
    return this.mailService ?? new DigestMailService(this.configService);
  }

  /**
   * Scheduled cron: Every Sunday at 08:00 UTC (0 8 * * 0).
   */
  @Cron('0 8 * * 0', { name: 'weekly-email-digest', timeZone: 'UTC' })
  async handleWeeklyDigestCron(): Promise<
    ProcessWeeklyDigestsSummary | undefined
  > {
    if (
      this.getConfig('CI_SMOKE_BOOT') === 'true' ||
      this.getConfig('DIGEST_CRON_ENABLED') === 'false'
    ) {
      return undefined;
    }
    return this.processWeeklyDigests();
  }

  /**
   * Aggregates stats and sends weekly digest emails to opted-in users idempotently.
   */
  async processWeeklyDigests(
    options?: ProcessWeeklyDigestsOptions,
  ): Promise<ProcessWeeklyDigestsSummary> {
    const now = options?.now ?? new Date();
    const weekKey = options?.weekKey ?? getIsoWeekKey(now);

    if (this.isRunning) {
      this.logger.warn(
        `Weekly digest job already running; skipping overlapping run for ${weekKey}.`,
      );
      return { weekKey, sent: 0, failed: 0, skipped: 0 };
    }

    this.isRunning = true;
    const batchSize = options?.batchSize ?? DEFAULT_BATCH_SIZE;
    const maxUsersPerRun = options?.maxUsersPerRun ?? Number.POSITIVE_INFINITY;
    const maxRetries =
      options?.maxRetries ??
      Number(this.getConfig('DIGEST_MAX_RETRIES') || DEFAULT_MAX_RETRIES);
    const maxWeeklyAttempts =
      options?.maxWeeklyAttempts ?? DEFAULT_MAX_WEEKLY_ATTEMPTS;
    const retryBaseDelayMs =
      options?.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS;
    const minSendIntervalMs =
      options?.minSendIntervalMs ??
      Number(
        this.getConfig('DIGEST_MIN_SEND_INTERVAL_MS') ||
          DEFAULT_MIN_SEND_INTERVAL_MS,
      );

    const windowEnd = now;
    const windowStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    let sent = 0;
    let failed = 0;
    let skipped = 0;
    let cursorId: string | undefined;
    let processedCount = 0;

    this.logger.log(`Starting Weekly Digest pipeline for ${weekKey}...`);

    try {
      while (processedCount < maxUsersPerRun) {
        const take = Math.min(batchSize, maxUsersPerRun - processedCount);
        const users = await this.prisma.user.findMany({
          where: {
            deletedAt: null,
            isAnonymized: false,
            email: { not: null },
          },
          select: {
            id: true,
            username: true,
            name: true,
            email: true,
            settings: true,
            userSettings: {
              select: {
                weeklyDigest: true,
                emailAlerts: true,
              },
            },
          },
          orderBy: { id: 'asc' },
          take,
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        });

        if (!users || users.length === 0) {
          break;
        }

        for (const user of users) {
          processedCount++;
          cursorId = user.id;

          const email =
            typeof user.email === 'string' ? user.email.trim() : '';
          if (!email || !email.includes('@')) {
            skipped++;
            continue;
          }

          if (!isWeeklyDigestOptedIn(user)) {
            skipped++;
            continue;
          }

          const outcome = await this.processUserDigest(
            { id: user.id, username: user.username, name: user.name, email },
            {
              now,
              weekKey,
              windowStart,
              windowEnd,
              maxRetries,
              maxWeeklyAttempts,
              retryBaseDelayMs,
              minSendIntervalMs,
            },
          );

          if (outcome === 'SENT') sent++;
          else if (outcome === 'FAILED') failed++;
          else skipped++;
        }

        if (users.length < take) {
          break;
        }
      }
    } finally {
      this.isRunning = false;
    }

    this.logger.log(
      `Weekly Digest (${weekKey}) complete. Sent: ${sent}, Failed: ${failed}, Skipped: ${skipped}`,
    );
    return { weekKey, sent, failed, skipped };
  }

  private async processUserDigest(
    user: { id: string; username: string; name?: string | null; email: string },
    params: {
      now: Date;
      weekKey: string;
      windowStart: Date;
      windowEnd: Date;
      maxRetries: number;
      maxWeeklyAttempts: number;
      retryBaseDelayMs: number;
      minSendIntervalMs: number;
    },
  ): Promise<'SENT' | 'FAILED' | 'SKIPPED'> {
    const prismaAny = this.prisma as any;
    const deliveryRepo = prismaAny.weeklyDigestDelivery;

    // 1. Per-week idempotency + per-user send-limit check
    if (deliveryRepo) {
      const existing = await deliveryRepo.findUnique({
        where: {
          userId_weekKey: { userId: user.id, weekKey: params.weekKey },
        },
      });

      if (
        existing &&
        (existing.status === 'SENT' || existing.status === 'PROCESSING')
      ) {
        return 'SKIPPED';
      }
      if (
        existing &&
        existing.status === 'FAILED' &&
        existing.attempts >= params.maxWeeklyAttempts
      ) {
        return 'SKIPPED';
      }

      if (params.minSendIntervalMs > 0 && deliveryRepo.findFirst) {
        const cooldownCutoff = new Date(
          params.now.getTime() - params.minSendIntervalMs,
        );
        const recent = await deliveryRepo.findFirst({
          where: {
            userId: user.id,
            status: 'SENT',
            sentAt: { gt: cooldownCutoff },
          },
        });
        if (recent) {
          return 'SKIPPED';
        }
      }

      // 2. Atomic claim for this user/week so concurrent workers never duplicate
      await deliveryRepo.upsert({
        where: {
          userId_weekKey: { userId: user.id, weekKey: params.weekKey },
        },
        create: {
          userId: user.id,
          weekKey: params.weekKey,
          status: 'PENDING',
          attempts: 0,
        },
        update: {},
      });

      const claimed = await deliveryRepo.updateMany({
        where: {
          userId: user.id,
          weekKey: params.weekKey,
          status: { in: ['PENDING', 'FAILED'] },
        },
        data: { status: 'PROCESSING' },
      });

      if (!claimed || claimed.count !== 1) {
        return 'SKIPPED';
      }
    } else {
      const fallbackKey = `${user.id}:${params.weekKey}`;
      if (this.fallbackSentKeys.has(fallbackKey)) {
        return 'SKIPPED';
      }
    }

    // 3. Re-verify opt-in immediately before delivery in case user just unsubscribed
    const latestOptIn = await this.recheckOptIn(user.id);
    if (!latestOptIn) {
      if (deliveryRepo) {
        await deliveryRepo.updateMany({
          where: { userId: user.id, weekKey: params.weekKey },
          data: { status: 'SKIPPED', lastError: null },
        });
      }
      return 'SKIPPED';
    }

    // 4. Compile digest stats and deliver with SMTP retries
    const digestPayload = await this.compileDigestForUser(
      user.id,
      user.username,
      user.name,
      {
        windowStart: params.windowStart,
        windowEnd: params.windowEnd,
        weekKey: params.weekKey,
      },
    );

    const deliveryResult = await this.deliverEmailWithRetries(
      user.email,
      digestPayload,
      params.maxRetries,
      params.retryBaseDelayMs,
    );

    if (deliveryResult.success) {
      if (deliveryRepo) {
        await deliveryRepo.updateMany({
          where: { userId: user.id, weekKey: params.weekKey },
          data: {
            status: 'SENT',
            sentAt: params.now,
            attempts: { increment: deliveryResult.attempts },
            xpGained: digestPayload.xpGainedThisWeek,
            rankCurrent: digestPayload.rankCurrent,
            rankDelta: digestPayload.rankDelta,
            challengesCompleted: digestPayload.challengesCompletedThisWeek,
            lastError: null,
          },
        });
      } else {
        this.fallbackSentKeys.add(`${user.id}:${params.weekKey}`);
      }
      return 'SENT';
    }

    this.logger.error(
      `Failed to dispatch weekly digest for user ${user.id} (${params.weekKey}) after ${deliveryResult.attempts} attempt(s): ${deliveryResult.error}`,
    );

    if (deliveryRepo) {
      await deliveryRepo.updateMany({
        where: { userId: user.id, weekKey: params.weekKey },
        data: {
          status: 'FAILED',
          attempts: { increment: deliveryResult.attempts },
          lastError: deliveryResult.error.slice(0, 500),
        },
      });
    }

    return 'FAILED';
  }

  private async recheckOptIn(userId: string): Promise<boolean> {
    if (typeof this.prisma.user.findUnique !== 'function') {
      return true;
    }
    try {
      const fresh = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          deletedAt: true,
          isAnonymized: true,
          settings: true,
          userSettings: { select: { weeklyDigest: true } },
        },
      });
      if (!fresh || fresh.deletedAt || fresh.isAnonymized) {
        return false;
      }
      return isWeeklyDigestOptedIn(fresh);
    } catch {
      return true;
    }
  }

  /**
   * Compiles stored weekly progress stats (XP gained, rank change, challenges completed,
   * GitHub activity, rival & active quest) and generates a signed one-click unsubscribe URL.
   */
  async compileDigestForUser(
    userId: string,
    username: string,
    name?: string | null,
    options?: CompileDigestOptions,
  ): Promise<WeeklyDigestData> {
    const windowEnd = options?.windowEnd ?? new Date();
    const windowStart =
      options?.windowStart ??
      new Date(windowEnd.getTime() - 7 * 24 * 60 * 60 * 1000);
    const weekKey = options?.weekKey ?? getIsoWeekKey(windowEnd);

    const [
      xpGainedThisWeek,
      rating,
      completedChallenges,
      activityCounts,
      activeChallenge,
    ] = await Promise.all([
      this.fetchWeeklyXpGained(userId, windowStart, windowEnd),
      this.fetchDeveloperRating(userId),
      this.fetchCompletedChallenges(userId, windowStart, windowEnd),
      this.fetchWeeklyActivityCounts(userId, windowStart, windowEnd),
      this.fetchActiveQuest(userId),
    ]);

    const currentXp = rating?.xp ?? 0;
    const currentLevel = rating?.level ?? 1;
    const rankCurrent = await this.resolveCurrentRank(rating, currentXp);
    const rankDelta = await this.resolveRankDelta(
      userId,
      weekKey,
      windowStart,
      rankCurrent,
      currentXp,
      xpGainedThisWeek,
    );
    const recommendedRival = await this.fetchRecommendedRival(
      userId,
      currentXp,
    );

    const unsubscribeUrl = this.buildSignedUnsubscribeUrl(userId);
    const appBaseUrl = (
      this.getConfig('APP_URL') || 'http://localhost:3000'
    ).replace(/\/$/, '');

    return {
      username,
      name: name || username,
      weekKey,
      xpGainedThisWeek,
      currentXp,
      currentLevel,
      challengesCompletedThisWeek: completedChallenges.count,
      completedChallengeTitles: completedChallenges.titles,
      commitsThisWeek: activityCounts.commits,
      prsThisWeek: activityCounts.prs,
      starsGainedThisWeek: activityCounts.stars,
      rankCurrent,
      rankDelta,
      recommendedRival,
      activeQuest: activeChallenge,
      unsubscribeUrl,
      settingsUrl: `${appBaseUrl}/settings`,
    };
  }

  private buildSignedUnsubscribeUrl(userId: string): string {
    const token = this.settingsService
      ? this.settingsService.createWeeklyDigestUnsubscribeToken(userId)
      : signDigestUnsubscribeToken(
          userId,
          resolveDigestUnsubscribeSecret(this.configService),
        );

    const port = this.getConfig('PORT') || '3001';
    const apiBaseUrl = (
      this.getConfig('API_URL') ||
      this.getConfig('BACKEND_URL') ||
      `http://localhost:${port}`
    ).replace(/\/$/, '');

    return `${apiBaseUrl}/api/v1/settings/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  private async fetchWeeklyXpGained(
    userId: string,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<number> {
    const prismaAny = this.prisma as any;
    const repo = prismaAny.xpTransaction;
    if (!repo) return 0;

    try {
      if (typeof repo.aggregate === 'function') {
        const agg = await repo.aggregate({
          where: {
            userId,
            createdAt: { gte: windowStart, lte: windowEnd },
          },
          _sum: { amount: true },
        });
        return typeof agg?._sum?.amount === 'number' ? agg._sum.amount : 0;
      }
      if (typeof repo.findMany === 'function') {
        const rows = await repo.findMany({
          where: {
            userId,
            createdAt: { gte: windowStart, lte: windowEnd },
          },
          select: { amount: true },
        });
        return (rows ?? []).reduce(
          (sum: number, row: { amount?: number }) =>
            sum + (typeof row.amount === 'number' ? row.amount : 0),
          0,
        );
      }
    } catch {
      return 0;
    }
    return 0;
  }

  private async fetchDeveloperRating(userId: string): Promise<{
    xp: number;
    level: number;
    rank: number;
  } | null> {
    const prismaAny = this.prisma as any;
    if (!prismaAny.developerRating?.findUnique) return null;
    try {
      return await prismaAny.developerRating.findUnique({
        where: { userId },
        select: { xp: true, level: true, rank: true },
      });
    } catch {
      return null;
    }
  }

  private async resolveCurrentRank(
    rating: { xp: number; rank: number } | null,
    currentXp: number,
  ): Promise<number> {
    if (!rating) return 0;
    if (typeof rating.rank === 'number' && rating.rank > 0) {
      return rating.rank;
    }
    const prismaAny = this.prisma as any;
    if (typeof prismaAny.developerRating?.count === 'function') {
      try {
        const ahead = await prismaAny.developerRating.count({
          where: { xp: { gt: currentXp } },
        });
        return ahead + 1;
      } catch {
        return 0;
      }
    }
    return 0;
  }

  private async resolveRankDelta(
    userId: string,
    weekKey: string,
    windowStart: Date,
    rankCurrent: number,
    currentXp: number,
    xpGainedThisWeek: number,
  ): Promise<number> {
    if (rankCurrent <= 0) return 0;
    const prismaAny = this.prisma as any;

    // 1. Prefer exact rank snapshot from the previous sent weekly digest
    if (typeof prismaAny.weeklyDigestDelivery?.findFirst === 'function') {
      try {
        const previousDelivery = await prismaAny.weeklyDigestDelivery.findFirst({
          where: {
            userId,
            status: 'SENT',
            weekKey: { not: weekKey },
            rankCurrent: { gt: 0 },
          },
          orderBy: { sentAt: 'desc' },
          select: { rankCurrent: true },
        });
        if (
          previousDelivery &&
          typeof previousDelivery.rankCurrent === 'number' &&
          previousDelivery.rankCurrent > 0
        ) {
          return previousDelivery.rankCurrent - rankCurrent;
        }
      } catch {
        // Continue to profile history fallback
      }
    }

    // 2. Fallback to DeveloperProfileHistory snapshot prior to the window
    if (
      typeof prismaAny.developerProfileHistory?.findFirst === 'function' &&
      typeof prismaAny.developerRating?.count === 'function'
    ) {
      try {
        const prevHistory = await prismaAny.developerProfileHistory.findFirst({
          where: {
            userId,
            recordedAt: { lte: windowStart },
          },
          orderBy: { recordedAt: 'desc' },
          select: { xp: true },
        });
        if (prevHistory && typeof prevHistory.xp === 'number') {
          const prevAhead = await prismaAny.developerRating.count({
            where: { xp: { gt: prevHistory.xp } },
          });
          return prevAhead + 1 - rankCurrent;
        }
      } catch {
        // Continue to XP delta fallback
      }
    }

    // 3. Estimate previous rank from stored XP minus weekly XP gained
    if (
      xpGainedThisWeek > 0 &&
      typeof prismaAny.developerRating?.count === 'function'
    ) {
      try {
        const previousXp = Math.max(0, currentXp - xpGainedThisWeek);
        const prevAhead = await prismaAny.developerRating.count({
          where: { xp: { gt: previousXp } },
        });
        return prevAhead + 1 - rankCurrent;
      } catch {
        return 0;
      }
    }

    return 0;
  }

  private async fetchCompletedChallenges(
    userId: string,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<{ count: number; titles: string[] }> {
    const prismaAny = this.prisma as any;
    const repo = prismaAny.userChallenge;
    if (!repo) return { count: 0, titles: [] };

    try {
      if (typeof repo.findMany === 'function') {
        const rows = await repo.findMany({
          where: {
            userId,
            isCompleted: true,
            completedAt: { gte: windowStart, lte: windowEnd },
          },
          include: {
            challenge: { select: { title: true } },
          },
          orderBy: { completedAt: 'desc' },
        });
        const list = Array.isArray(rows) ? rows : [];
        const titles = list
          .map((item: { challenge?: { title?: string } }) => item.challenge?.title)
          .filter((title): title is string => Boolean(title));
        return { count: list.length, titles };
      }
      if (typeof repo.count === 'function') {
        const count = await repo.count({
          where: {
            userId,
            isCompleted: true,
            completedAt: { gte: windowStart, lte: windowEnd },
          },
        });
        return { count: Number(count) || 0, titles: [] };
      }
    } catch {
      return { count: 0, titles: [] };
    }
    return { count: 0, titles: [] };
  }

  private async fetchWeeklyActivityCounts(
    userId: string,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<{ commits: number; prs: number; stars: number }> {
    const prismaAny = this.prisma as any;
    const repo = prismaAny.activity;
    if (!repo || typeof repo.findMany !== 'function') {
      return { commits: 0, prs: 0, stars: 0 };
    }

    try {
      const activities = await repo.findMany({
        where: {
          userId,
          createdAt: { gte: windowStart, lte: windowEnd },
        },
        select: { type: true },
      });

      let commits = 0;
      let prs = 0;
      let stars = 0;
      for (const item of activities ?? []) {
        if (item.type === 'COMMIT') commits++;
        else if (item.type === 'PULL_REQUEST') prs++;
        else if (item.type === 'STAR') stars++;
      }
      return { commits, prs, stars };
    } catch {
      return { commits: 0, prs: 0, stars: 0 };
    }
  }

  private async fetchActiveQuest(userId: string): Promise<{
    title: string;
    progress: number;
    goal: number;
  } | null> {
    const prismaAny = this.prisma as any;
    const repo = prismaAny.userChallenge;
    if (!repo || typeof repo.findFirst !== 'function') return null;

    try {
      const row = await repo.findFirst({
        where: {
          userId,
          isCompleted: false,
          status: 'IN_PROGRESS',
        },
        include: {
          challenge: { select: { title: true, target: true } },
        },
        orderBy: { challenge: { expiresAt: 'asc' } },
      });

      if (!row?.challenge?.title || !row.challenge.target) return null;
      return {
        title: row.challenge.title,
        progress: row.progress ?? 0,
        goal: row.challenge.target,
      };
    } catch {
      return null;
    }
  }

  private async fetchRecommendedRival(
    userId: string,
    currentXp: number,
  ): Promise<{ username: string; score: number } | null> {
    const prismaAny = this.prisma as any;
    const repo = prismaAny.developerRating;
    if (!repo || typeof repo.findFirst !== 'function') return null;

    try {
      const candidate =
        (await repo.findFirst({
          where: {
            userId: { not: userId },
            xp: { gte: currentXp },
            user: { deletedAt: null, isAnonymized: false },
          },
          orderBy: { xp: 'asc' },
          select: {
            xp: true,
            user: { select: { username: true } },
          },
        })) ??
        (await repo.findFirst({
          where: {
            userId: { not: userId },
            xp: { lte: currentXp },
            user: { deletedAt: null, isAnonymized: false },
          },
          orderBy: { xp: 'desc' },
          select: {
            xp: true,
            user: { select: { username: true } },
          },
        }));

      if (!candidate?.user?.username) return null;
      return {
        username: candidate.user.username,
        score: candidate.xp ?? 0,
      };
    } catch {
      return null;
    }
  }

  private async deliverEmailWithRetries(
    to: string,
    data: WeeklyDigestData,
    maxRetries: number,
    baseDelayMs: number,
  ): Promise<{ success: boolean; attempts: number; error: string }> {
    const html = renderWeeklyDigestHtml(data);
    const text = renderWeeklyDigestText(data);
    const subject = `Your CodePulse Weekly Digest (${data.weekKey || 'This Week'})`;
    const mailer = this.getMailer();

    const totalAttempts = Math.max(1, maxRetries);
    let lastError = 'Unknown SMTP error';

    for (let attempt = 1; attempt <= totalAttempts; attempt++) {
      try {
        await mailer.sendMail({
          to,
          subject,
          html,
          text,
          headers: {
            'List-Unsubscribe': `<${data.unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        });
        return { success: true, attempts: attempt, error: '' };
      } catch (err: unknown) {
        lastError =
          err instanceof Error ? err.message : String(err || 'SMTP failure');

        if (isPermanentSmtpError(err) || attempt >= totalAttempts) {
          return { success: false, attempts: attempt, error: lastError };
        }

        const backoffMs = baseDelayMs * 2 ** (attempt - 1);
        this.logger.warn(
          `SMTP delivery attempt ${attempt}/${totalAttempts} failed for ${to}: ${lastError}. Retrying in ${backoffMs}ms...`,
        );
        await delay(backoffMs);
      }
    }

    return { success: false, attempts: totalAttempts, error: lastError };
  }
}
