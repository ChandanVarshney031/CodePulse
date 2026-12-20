import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';

export const WAKATIME_CACHE_TTL_MS = 30 * 60 * 1000;
export const WAKATIME_TIMEOUT_MS = 6000;
const DEV_FALLBACK_KEY_SEED = 'dev-only-wakatime-encryption-secret';

export interface EncryptedWakaTimeSecret {
  alg: 'aes-256-gcm';
  iv: string;
  authTag: string;
  ciphertext: string;
}

export interface WakaTimeMetricItem {
  name: string;
  hours: number;
  percent: number;
}

export interface WakaTimeWeeklySummary {
  weeklyCodingHours: number;
  dailyAverageMinutes: number;
  rangeText: string;
  topLanguages: WakaTimeMetricItem[];
  topEditors: WakaTimeMetricItem[];
  updatedAt: string;
}

export interface WakaTimeAnalyticsResponse {
  connected: boolean;
  stats: WakaTimeWeeklySummary | null;
  degraded: boolean;
  rateLimited?: boolean;
  invalidKey?: boolean;
  notice?: string;
}

interface StoredWakaTimeIntegration {
  encryptedKey: EncryptedWakaTimeSecret;
  connectedAt: string;
  updatedAt: string;
  cachedStats?: WakaTimeWeeklySummary;
}

interface MemoryCacheEntry {
  stats: WakaTimeWeeklySummary;
  expiresAt: number;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

export function resolveWakatimeEncryptionKey(configService?: ConfigService): Buffer {
  const configured =
    configService?.get<string>('WAKATIME_ENCRYPTION_KEY') ||
    configService?.get<string>('ENCRYPTION_KEY') ||
    configService?.get<string>('JWT_SECRET') ||
    process.env.WAKATIME_ENCRYPTION_KEY ||
    process.env.ENCRYPTION_KEY ||
    process.env.JWT_SECRET;

  const secret =
    configured && configured.trim().length > 0 ? configured.trim() : null;

  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'WAKATIME_ENCRYPTION_KEY, ENCRYPTION_KEY, or JWT_SECRET must be set in production.',
      );
    }
    return createHash('sha256').update(DEV_FALLBACK_KEY_SEED, 'utf8').digest();
  }

  return createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptWakatimeApiKey(
  apiKey: string,
  key: Buffer,
): EncryptedWakaTimeSecret {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(apiKey, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return {
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

export function decryptWakatimeApiKey(
  payload: EncryptedWakaTimeSecret,
  key: Buffer,
): string {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

export function validateWakatimeApiKeyFormat(rawKey: unknown): string {
  if (typeof rawKey !== 'string') {
    throw new BadRequestException('WakaTime API key must be a string.');
  }
  const trimmed = rawKey.trim();
  if (trimmed.length < 12 || trimmed.length > 256 || /\s/.test(trimmed)) {
    throw new BadRequestException(
      'Invalid WakaTime API key format. Paste your personal Secret API Key without spaces.',
    );
  }
  return trimmed;
}

interface RawWakaTimeSegment {
  name?: string;
  total_seconds?: number;
  percent?: number;
}

interface RawWakaTimeStatsPayload {
  data?: {
    total_seconds?: number;
    daily_average?: number;
    human_readable_range?: string;
    languages?: RawWakaTimeSegment[];
    editors?: RawWakaTimeSegment[];
  };
}

export function mapWakatimeStatsPayload(
  payload: RawWakaTimeStatsPayload,
  updatedAt = new Date().toISOString(),
): WakaTimeWeeklySummary {
  const data = payload?.data ?? {};
  const totalSeconds = Math.max(0, Number(data.total_seconds ?? 0));
  const dailyAverageSec = Math.max(0, Number(data.daily_average ?? 0));

  const mapTopItems = (items: RawWakaTimeSegment[] | undefined): WakaTimeMetricItem[] =>
    (Array.isArray(items) ? items : [])
      .filter((item) => Boolean(item?.name))
      .slice(0, 5)
      .map((item) => ({
        name: String(item.name),
        hours: Number((Math.max(0, Number(item.total_seconds ?? 0)) / 3600).toFixed(1)),
        percent: Math.round(Math.max(0, Number(item.percent ?? 0))),
      }));

  return {
    weeklyCodingHours: Number((totalSeconds / 3600).toFixed(1)),
    dailyAverageMinutes: Math.round(dailyAverageSec / 60),
    rangeText:
      typeof data.human_readable_range === 'string' && data.human_readable_range
        ? data.human_readable_range
        : 'last 7 days',
    topLanguages: mapTopItems(data.languages),
    topEditors: mapTopItems(data.editors),
    updatedAt,
  };
}

function isStoredIntegration(val: unknown): val is StoredWakaTimeIntegration {
  const obj = asRecord(val);
  if (!obj) return false;
  const enc = asRecord(obj.encryptedKey);
  return Boolean(
    enc &&
      enc.alg === 'aes-256-gcm' &&
      typeof enc.iv === 'string' &&
      typeof enc.authTag === 'string' &&
      typeof enc.ciphertext === 'string',
  );
}

@Injectable()
export class WakaTimeService {
  private readonly statsCache = new Map<string, MemoryCacheEntry>();
  private readonly fetchFn: typeof fetch;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly configService?: ConfigService,
    @Optional() fetchFn?: typeof fetch,
  ) {
    this.fetchFn = fetchFn ?? fetch;
  }

  clearStatsCache(userId?: string): void {
    if (userId) {
      this.statsCache.delete(userId);
    } else {
      this.statsCache.clear();
    }
  }

  private async callWakaTimeWeeklyStats(
    apiKey: string,
  ): Promise<
    | { ok: true; summary: WakaTimeWeeklySummary }
    | { ok: false; status: number; rateLimited: boolean; invalidKey: boolean }
  > {
    const encodedAuth = Buffer.from(apiKey, 'utf8').toString('base64');
    const url = 'https://wakatime.com/api/v1/users/current/stats/last_7_days';

    try {
      const res = await this.fetchFn(url, {
        headers: {
          Authorization: `Basic ${encodedAuth}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(WAKATIME_TIMEOUT_MS),
      });

      if (res.status === 401 || res.status === 403) {
        return { ok: false, status: res.status, rateLimited: false, invalidKey: true };
      }
      if (res.status === 429) {
        return { ok: false, status: 429, rateLimited: true, invalidKey: false };
      }
      if (!res.ok) {
        return { ok: false, status: res.status, rateLimited: false, invalidKey: false };
      }

      const json = (await res.json()) as RawWakaTimeStatsPayload;
      return { ok: true, summary: mapWakatimeStatsPayload(json) };
    } catch {
      return { ok: false, status: 0, rateLimited: false, invalidKey: false };
    }
  }

  async getAnalytics(
    userId: string,
    nowMs = Date.now(),
  ): Promise<WakaTimeAnalyticsResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, settings: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const settingsObj = asRecord(user.settings);
    const integrations = asRecord(settingsObj?.integrations);
    const stored = integrations?.wakatime;

    if (!isStoredIntegration(stored)) {
      return { connected: false, stats: null, degraded: false };
    }

    const memCached = this.statsCache.get(userId);
    if (memCached && nowMs < memCached.expiresAt) {
      return {
        connected: true,
        stats: memCached.stats,
        degraded: false,
      };
    }

    const keyBuffer = resolveWakatimeEncryptionKey(this.configService);
    let apiKey: string;
    try {
      apiKey = decryptWakatimeApiKey(stored.encryptedKey, keyBuffer);
    } catch {
      return {
        connected: true,
        stats: stored.cachedStats ?? null,
        degraded: true,
        invalidKey: true,
        notice: 'Stored WakaTime key could not be decrypted; please reconnect your API key.',
      };
    }

    const upstream = await this.callWakaTimeWeeklyStats(apiKey);
    if (upstream.ok) {
      this.statsCache.set(userId, {
        stats: upstream.summary,
        expiresAt: nowMs + WAKATIME_CACHE_TTL_MS,
      });
      await this.persistCachedSummary(userId, settingsObj, stored, upstream.summary);
      return {
        connected: true,
        stats: upstream.summary,
        degraded: false,
      };
    }

    const fallbackStats = memCached?.stats ?? stored.cachedStats ?? null;
    if (upstream.invalidKey) {
      return {
        connected: true,
        stats: fallbackStats,
        degraded: true,
        invalidKey: true,
        notice: 'WakaTime rejected the stored API key. Reconnect with a fresh API key.',
      };
    }
    if (upstream.rateLimited) {
      return {
        connected: true,
        stats: fallbackStats,
        degraded: true,
        rateLimited: true,
        notice: fallbackStats
          ? 'WakaTime API rate limit reached; showing your cached weekly summary.'
          : 'WakaTime API rate limit reached; stats will refresh automatically later.',
      };
    }

    return {
      connected: true,
      stats: fallbackStats,
      degraded: true,
      notice: fallbackStats
        ? 'WakaTime is temporarily unavailable; showing your cached weekly summary.'
        : 'WakaTime is temporarily unavailable. Please try refreshing again shortly.',
    };
  }

  async connect(
    userId: string,
    rawApiKey: unknown,
    nowMs = Date.now(),
  ): Promise<WakaTimeAnalyticsResponse> {
    const apiKey = validateWakatimeApiKeyFormat(rawApiKey);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, settings: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const upstream = await this.callWakaTimeWeeklyStats(apiKey);
    if (!upstream.ok) {
      if (upstream.invalidKey) {
        throw new BadRequestException(
          'Invalid WakaTime API key. Please check your key in WakaTime settings.',
        );
      }
      if (upstream.rateLimited) {
        throw new BadRequestException(
          'WakaTime rate limit reached while verifying your API key. Please wait a moment and try again.',
        );
      }
      throw new BadRequestException(
        'Could not verify WakaTime API key right now. Please try again.',
      );
    }

    const encryptionKey = resolveWakatimeEncryptionKey(this.configService);
    const encryptedKey = encryptWakatimeApiKey(apiKey, encryptionKey);
    const nowIso = new Date(nowMs).toISOString();

    const prevSettings = asRecord(user.settings) ?? {};
    const prevIntegrations = asRecord(prevSettings.integrations) ?? {};
    const nextWaka: StoredWakaTimeIntegration = {
      encryptedKey,
      connectedAt: nowIso,
      updatedAt: nowIso,
      cachedStats: upstream.summary,
    };

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        settings: {
          ...prevSettings,
          integrations: {
            ...prevIntegrations,
            wakatime: nextWaka,
          },
        } as unknown as Prisma.InputJsonValue,
      },
      select: { settings: true },
    });

    this.statsCache.set(userId, {
      stats: upstream.summary,
      expiresAt: nowMs + WAKATIME_CACHE_TTL_MS,
    });

    return {
      connected: true,
      stats: upstream.summary,
      degraded: false,
    };
  }

  async disconnect(userId: string): Promise<WakaTimeAnalyticsResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, settings: true },
    });
    if (!user) throw new NotFoundException('User not found');

    this.statsCache.delete(userId);

    const prevSettings = asRecord(user.settings) ?? {};
    const prevIntegrations = { ...(asRecord(prevSettings.integrations) ?? {}) };
    delete prevIntegrations.wakatime;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        settings: {
          ...prevSettings,
          integrations: prevIntegrations,
        } as unknown as Prisma.InputJsonValue,
      },
      select: { settings: true },
    });

    return {
      connected: false,
      stats: null,
      degraded: false,
    };
  }

  private async persistCachedSummary(
    userId: string,
    settingsObj: Record<string, unknown> | null,
    stored: StoredWakaTimeIntegration,
    summary: WakaTimeWeeklySummary,
  ): Promise<void> {
    try {
      const prevSettings = settingsObj ?? {};
      const prevIntegrations = asRecord(prevSettings.integrations) ?? {};
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          settings: {
            ...prevSettings,
            integrations: {
              ...prevIntegrations,
              wakatime: {
                ...stored,
                updatedAt: summary.updatedAt,
                cachedStats: summary,
              },
            },
          } as unknown as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
    } catch {
      // Non-critical cache snapshot write
    }
  }
}
