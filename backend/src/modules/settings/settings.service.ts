import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DIGEST_UNSUBSCRIBE_TYPE,
  resolveDigestUnsubscribeSecret,
  signDigestUnsubscribeToken,
  verifyDigestUnsubscribeToken,
} from './digest-unsubscribe-token';

type SettingsRecord = Record<string, unknown>;
const THEMES = ['default', 'cyberpunk', 'synthwave', 'nord', 'dracula'];
const COLOR_VISION = [
  'normal',
  'protanopia',
  'deuteranopia',
  'tritanopia',
  'monochrome',
];
const ACCENTS = ['purple', 'blue', 'emerald', 'orange', 'pink'];
const LANDING_TABS = [
  'dashboard',
  'analytics',
  'battles',
  'repositories',
  'leaderboard',
  'challenges',
];
const NOTIFICATION_KEYS = [
  'battleChallenges',
  'weeklyDigest',
  'achievementUnlocks',
  'leaderboardUpdates',
  'challengeReminders',
  'productUpdates',
];

function record(value: unknown): SettingsRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as SettingsRecord)
    : null;
}

/**
 * Returns true when the user has opted out of appearing on the weekly trending leaderboard
 * (via trendingOptOut flag or private privacy mode).
 */
export function isTrendingOptedOut(
  user:
    | {
        settings?: unknown;
        userSettings?: {
          trendingOptOut?: boolean | null;
          privacy?: string | null;
        } | null;
      }
    | null
    | undefined,
): boolean {
  if (!user) return false;
  const settingsObj = record(user.settings);
  const privacySettings = record(settingsObj?.privacySettings);
  if (
    settingsObj?.trendingOptOut === true ||
    privacySettings?.trendingOptOut === true ||
    user.userSettings?.trendingOptOut === true
  ) {
    return true;
  }
  return (
    settingsObj?.privacy === 'private' ||
    user.userSettings?.privacy === 'private'
  );
}

/**
 * Returns true only when the user has explicitly opted in to the weekly digest
 * and has not opted out in either User.settings JSON or UserSettings.
 */
export function isWeeklyDigestOptedIn(
  user:
    | {
        settings?: unknown;
        userSettings?: { weeklyDigest?: boolean | null } | null;
      }
    | null
    | undefined,
): boolean {
  if (!user) return false;
  const settingsObj = record(user.settings);
  const notifications = record(settingsObj?.notifications);
  if (
    notifications?.weeklyDigest === false ||
    user.userSettings?.weeklyDigest === false
  ) {
    return false;
  }
  return (
    notifications?.weeklyDigest === true ||
    user.userSettings?.weeklyDigest === true
  );
}

function readableAccent(value: string): boolean {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return false;
  const channels = [1, 3, 5].map((index) => {
    const rgb = parseInt(value.slice(index, index + 2), 16) / 255;
    return rgb <= 0.04045 ? rgb / 12.92 : ((rgb + 0.055) / 1.055) ** 2.4;
  });
  const luminance =
    channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return 1.05 / (luminance + 0.05) >= 4.5;
}

function validateAppearance(value: unknown): SettingsRecord {
  const input = record(value);
  if (!input) throw new BadRequestException('appearance must be an object');
  const result: SettingsRecord = {};
  const choices: Record<string, string[]> = {
    theme: ['dark', 'light', 'system'],
    accentColor: ACCENTS,
    colorVisionTheme: COLOR_VISION,
    developerTheme: THEMES,
    defaultLandingTab: LANDING_TABS,
  };
  for (const [key, options] of Object.entries(choices)) {
    if (key in input) {
      if (typeof input[key] !== 'string' || !options.includes(input[key])) {
        throw new BadRequestException(`Invalid ${key}`);
      }
      result[key] = input[key];
    }
  }
  for (const key of ['compactTableView', 'reducedMotion']) {
    if (key in input) {
      if (typeof input[key] !== 'boolean')
        throw new BadRequestException(`Invalid ${key}`);
      result[key] = input[key];
    }
  }
  if ('customAccent' in input) {
    if (
      input.customAccent !== null &&
      (typeof input.customAccent !== 'string' ||
        !readableAccent(input.customAccent))
    ) {
      throw new BadRequestException('Custom accent must meet WCAG AA contrast');
    }
    result.customAccent = input.customAccent;
  }
  return result;
}

function validateNotifications(value: unknown): SettingsRecord {
  const input = record(value);
  if (!input) throw new BadRequestException('notifications must be an object');
  const result: SettingsRecord = {};
  for (const key of NOTIFICATION_KEYS) {
    if (key in input) {
      if (typeof input[key] !== 'boolean')
        throw new BadRequestException(`Invalid ${key}`);
      result[key] = input[key];
    }
  }
  return result;
}

export function validateStackOverflowUserId(
  rawId: unknown,
): string {
  if (typeof rawId !== 'string' && typeof rawId !== 'number') {
    throw new BadRequestException(
      'Stack Overflow account ID must be a numeric string',
    );
  }
  const normalized = String(rawId).trim();
  if (!/^\d{1,12}$/.test(normalized) || Number(normalized) <= 0) {
    throw new BadRequestException(
      'Stack Overflow account ID must be a positive numeric ID (1–12 digits)',
    );
  }
  return normalized;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async getUserSettings(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { settings: true, userSettings: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user.userSettings || user.settings;
  }

  async updateUserSettings(userId: string, value: unknown) {
    const input = record(value);
    if (
      !input ||
      (!('appearance' in input) &&
        !('notifications' in input) &&
        !('privacy' in input) &&
        !('trendingOptOut' in input))
    ) {
      throw new BadRequestException('No settings provided');
    }
    if ('trendingOptOut' in input && typeof input.trendingOptOut !== 'boolean') {
      throw new BadRequestException('trendingOptOut must be a boolean');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { settings: true },
    });
    if (!user) throw new NotFoundException('User not found');
    const previous = record(user.settings) ?? {};
    const hasTrendingOptOut =
      'trendingOptOut' in input || 'trendingOptOut' in previous;
    const trendingOptOut =
      'trendingOptOut' in input
        ? Boolean(input.trendingOptOut)
        : Boolean(previous.trendingOptOut ?? false);
    const next: SettingsRecord = {
      appearance: {
        ...(record(previous.appearance) ?? {}),
        ...('appearance' in input ? validateAppearance(input.appearance) : {}),
      },
      notifications: {
        ...(record(previous.notifications) ?? {}),
        ...('notifications' in input
          ? validateNotifications(input.notifications)
          : {}),
      },
      privacy: typeof input.privacy === 'string' ? input.privacy : (previous.privacy || 'public'),
      ...(hasTrendingOptOut ? { trendingOptOut } : {}),
    };
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { settings: next as Prisma.InputJsonValue },
      select: { settings: true },
    });

    // Also persist strongly typed settings to UserSettings table if available
    try {
      const appearance = record(next.appearance) ?? {};
      const notifications = record(next.notifications) ?? {};
      const prismaAny = this.prisma as any;
      if (prismaAny.userSettings) {
        await prismaAny.userSettings.upsert({
          where: { userId },
          create: {
            userId,
            theme: String(appearance.theme || 'dark'),
            accentColor: String(appearance.accentColor || 'purple'),
            colorVisionTheme: String(appearance.colorVisionTheme || 'normal'),
            developerTheme: String(appearance.developerTheme || 'default'),
            defaultLandingTab: String(appearance.defaultLandingTab || 'dashboard'),
            compactTableView: Boolean(appearance.compactTableView ?? false),
            reducedMotion: Boolean(appearance.reducedMotion ?? false),
            notificationsEnabled: true,
            emailAlerts: Boolean(notifications.weeklyDigest ?? false),
            soundEffectsEnabled: true,
            battleChallenges: Boolean(notifications.battleChallenges ?? true),
            weeklyDigest: Boolean(notifications.weeklyDigest ?? false),
            achievementUnlocks: Boolean(notifications.achievementUnlocks ?? true),
            leaderboardUpdates: Boolean(notifications.leaderboardUpdates ?? true),
            challengeReminders: Boolean(notifications.challengeReminders ?? true),
            productUpdates: Boolean(notifications.productUpdates ?? false),
            trendingOptOut: Boolean(next.trendingOptOut ?? false),
            privacy: String(next.privacy || 'public'),
          },
          update: {
            theme: appearance.theme ? String(appearance.theme) : undefined,
            accentColor: appearance.accentColor ? String(appearance.accentColor) : undefined,
            colorVisionTheme: appearance.colorVisionTheme ? String(appearance.colorVisionTheme) : undefined,
            developerTheme: appearance.developerTheme ? String(appearance.developerTheme) : undefined,
            defaultLandingTab: appearance.defaultLandingTab ? String(appearance.defaultLandingTab) : undefined,
            compactTableView: typeof appearance.compactTableView === 'boolean' ? appearance.compactTableView : undefined,
            reducedMotion: typeof appearance.reducedMotion === 'boolean' ? appearance.reducedMotion : undefined,
            emailAlerts: typeof notifications.weeklyDigest === 'boolean' ? notifications.weeklyDigest : undefined,
            battleChallenges: typeof notifications.battleChallenges === 'boolean' ? notifications.battleChallenges : undefined,
            weeklyDigest: typeof notifications.weeklyDigest === 'boolean' ? notifications.weeklyDigest : undefined,
            achievementUnlocks: typeof notifications.achievementUnlocks === 'boolean' ? notifications.achievementUnlocks : undefined,
            leaderboardUpdates: typeof notifications.leaderboardUpdates === 'boolean' ? notifications.leaderboardUpdates : undefined,
            challengeReminders: typeof notifications.challengeReminders === 'boolean' ? notifications.challengeReminders : undefined,
            productUpdates: typeof notifications.productUpdates === 'boolean' ? notifications.productUpdates : undefined,
            trendingOptOut: 'trendingOptOut' in input ? trendingOptOut : undefined,
            privacy: next.privacy ? String(next.privacy) : undefined,
          },
        });
      }
    } catch {
      // Graceful fallback to User.settings json
    }

    return updated.settings;
  }

  /**
   * Explicitly sets weekly digest opt-in state for a user and syncs UserSettings.
   */
  async setWeeklyDigestOptIn(userId: string, enabled: boolean) {
    if (typeof enabled !== 'boolean') {
      throw new BadRequestException('enabled must be a boolean');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, settings: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const previous = record(user.settings) ?? {};
    const prevNotifications = record(previous.notifications) ?? {};
    const next = {
      ...previous,
      notifications: {
        ...prevNotifications,
        weeklyDigest: enabled,
      },
    };

    await this.prisma.user.update({
      where: { id: userId },
      data: { settings: next as Prisma.InputJsonValue },
      select: { settings: true },
    });

    try {
      const prismaAny = this.prisma as any;
      if (prismaAny.userSettings) {
        await prismaAny.userSettings.upsert({
          where: { userId },
          create: {
            userId,
            weeklyDigest: enabled,
            emailAlerts: enabled,
          },
          update: {
            weeklyDigest: enabled,
            emailAlerts: enabled,
          },
        });
      }
    } catch {
      // Graceful fallback to User.settings JSON when UserSettings is unavailable
    }

    return { userId, weeklyDigest: enabled };
  }

  /**
   * Generates a signed one-click unsubscribe token for weekly digest emails.
   */
  createWeeklyDigestUnsubscribeToken(userId: string): string {
    const secret = resolveDigestUnsubscribeSecret(this.configService);
    return signDigestUnsubscribeToken(userId, secret);
  }

  /**
   * Verifies a signed one-click unsubscribe token and immediately opts the user out.
   */
  async unsubscribeWithToken(token: string) {
    const secret = resolveDigestUnsubscribeSecret(this.configService);
    const payload = verifyDigestUnsubscribeToken(token, secret);
    await this.setWeeklyDigestOptIn(payload.sub, false);
    return {
      unsubscribed: true,
      type: DIGEST_UNSUBSCRIBE_TYPE,
      userId: payload.sub,
      message: 'You have been unsubscribed from CodePulse weekly digest emails.',
    };
  }

  async getStackOverflowLink(userId: string): Promise<{ stackOverflowUserId: string | null }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, settings: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const settingsObj = record(user.settings);
    const integrations = record(settingsObj?.integrations);
    const linkedId =
      typeof integrations?.stackOverflowUserId === 'string' &&
      /^\d{1,12}$/.test(integrations.stackOverflowUserId)
        ? integrations.stackOverflowUserId
        : null;

    return { stackOverflowUserId: linkedId };
  }

  async setStackOverflowLink(
    userId: string,
    rawAccountId: string | number | null | undefined,
  ): Promise<{ stackOverflowUserId: string | null }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, settings: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const nextAccountId =
      rawAccountId === null || rawAccountId === undefined || rawAccountId === ''
        ? null
        : validateStackOverflowUserId(rawAccountId);

    const previous = record(user.settings) ?? {};
    const prevIntegrations = { ...(record(previous.integrations) ?? {}) };
    if (nextAccountId === null) {
      delete prevIntegrations.stackOverflowUserId;
    } else {
      prevIntegrations.stackOverflowUserId = nextAccountId;
    }

    const next = {
      ...previous,
      integrations: prevIntegrations,
    };

    await this.prisma.user.update({
      where: { id: userId },
      data: { settings: next as Prisma.InputJsonValue },
      select: { settings: true },
    });

    return { stackOverflowUserId: nextAccountId };
  /**
   * Explicitly updates whether the user opts out of appearing on the weekly trending leaderboard.
   */
  async setTrendingOptOut(userId: string, optOut: boolean) {
    if (typeof optOut !== 'boolean') {
      throw new BadRequestException('trendingOptOut must be a boolean');
    }
    await this.updateUserSettings(userId, { trendingOptOut: optOut });
    return { userId, trendingOptOut: optOut };
  }
}
