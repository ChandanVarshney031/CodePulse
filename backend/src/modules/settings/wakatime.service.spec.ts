import { BadRequestException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import {
  WakaTimeService,
  WAKATIME_CACHE_TTL_MS,
  decryptWakatimeApiKey,
  encryptWakatimeApiKey,
  resolveWakatimeEncryptionKey,
} from './wakatime.service';

describe('WakaTimeService (#8407)', () => {
  const userStore = new Map<string, Record<string, unknown>>();
  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const settings = userStore.get(where.id);
        return settings !== undefined ? { id: where.id, settings } : null;
      }),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { settings: Record<string, unknown> };
        }) => {
          userStore.set(where.id, data.settings);
          return { settings: data.settings };
        },
      ),
    },
  };

  const configService = {
    get: jest.fn((key: string) =>
      key === 'WAKATIME_ENCRYPTION_KEY' ? 'test-wakatime-master-secret' : undefined,
    ),
  } as unknown as ConfigService;

  beforeEach(() => {
    userStore.clear();
    jest.clearAllMocks();
    userStore.set('alice', { appearance: { theme: 'dark' } });
  });

  it('encrypts API keys with AES-256-GCM and rejects tampered ciphertext/authTag', () => {
    const key = resolveWakatimeEncryptionKey(configService);
    const enc1 = encryptWakatimeApiKey('waka_secret_api_key_1234', key);
    const enc2 = encryptWakatimeApiKey('waka_secret_api_key_1234', key);

    expect(enc1.alg).toBe('aes-256-gcm');
    expect(enc1.iv).not.toBe(enc2.iv);
    expect(enc1.ciphertext).not.toContain('waka_secret');
    expect(decryptWakatimeApiKey(enc1, key)).toBe('waka_secret_api_key_1234');

    expect(() =>
      decryptWakatimeApiKey({ ...enc1, authTag: Buffer.alloc(16, 1).toString('base64') }, key),
    ).toThrow();
  });

  it('connects with a valid key, stores it encrypted at rest, never returns keys to client, and maps stats', async () => {
    const mockFetch = jest.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            total_seconds: 126000, // 35.0 hours
            daily_average: 18000, // 300 minutes
            human_readable_range: 'last 7 days',
            languages: [
              { name: 'TypeScript', total_seconds: 75600, percent: 60 },
              { name: 'Rust', total_seconds: 50400, percent: 40 },
            ],
            editors: [
              { name: 'VS Code', total_seconds: 90000, percent: 71 },
              { name: 'Neovim', total_seconds: 36000, percent: 29 },
            ],
          },
        }),
        { status: 200 },
      ),
    );

    const service = new WakaTimeService(
      prisma as unknown as PrismaService,
      configService,
      mockFetch as unknown as typeof fetch,
    );

    const rawKey = 'waka_valid_secret_token_9876';
    const response = await service.connect('alice', rawKey);

    expect(response.connected).toBe(true);
    expect(response.degraded).toBe(false);
    expect(response.stats).toMatchObject({
      weeklyCodingHours: 35,
      dailyAverageMinutes: 300,
      topLanguages: [
        { name: 'TypeScript', hours: 21, percent: 60 },
        { name: 'Rust', hours: 14, percent: 40 },
      ],
      topEditors: [
        { name: 'VS Code', hours: 25, percent: 71 },
        { name: 'Neovim', hours: 10, percent: 29 },
      ],
    });

    // API key (plaintext or ciphertext) must never appear in API response
    const serializedResponse = JSON.stringify(response);
    expect(serializedResponse).not.toContain('waka_valid_secret');
    expect(serializedResponse).not.toContain('encryptedKey');
    expect(serializedResponse).not.toContain('ciphertext');

    // Stored record contains encryptedKey and not plaintext
    const persisted = JSON.stringify(userStore.get('alice'));
    expect(persisted).toContain('aes-256-gcm');
    expect(persisted).not.toContain(rawKey);
  });

  it('rejects malformed or unauthorized WakaTime API keys without saving credentials', async () => {
    const unauthorizedFetch = jest.fn(async () => new Response('Unauthorized', { status: 401 }));
    const service = new WakaTimeService(
      prisma as unknown as PrismaService,
      configService,
      unauthorizedFetch as unknown as typeof fetch,
    );

    await expect(service.connect('alice', 'short')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.connect('alice', 'waka_invalid_key_12345'),
    ).rejects.toThrow(/Invalid WakaTime API key/i);

    const aliceSettings = userStore.get('alice') as Record<string, any>;
    expect(aliceSettings.integrations).toBeUndefined();
  });

  it('degrades gracefully on rate limit (429) or network errors using cached stats', async () => {
    let clock = 1_000_000;
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              total_seconds: 72000,
              daily_average: 10800,
              languages: [{ name: 'Go', total_seconds: 72000, percent: 100 }],
              editors: [{ name: 'GoLand', total_seconds: 72000, percent: 100 }],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response('Too Many Requests', { status: 429 }))
      .mockRejectedValueOnce(new Error('ETIMEDOUT'));

    const service = new WakaTimeService(
      prisma as unknown as PrismaService,
      configService,
      mockFetch as unknown as typeof fetch,
    );

    await service.connect('alice', 'waka_rate_limit_key_123', clock);

    // Within cache TTL -> returns cached without hitting upstream
    const cached = await service.getAnalytics('alice', clock + 60_000);
    expect(cached.connected).toBe(true);
    expect(cached.stats?.weeklyCodingHours).toBe(20);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Advance past cache TTL -> upstream returns 429 -> degrades cleanly with stale cache
    const rateLimited = await service.getAnalytics(
      'alice',
      clock + WAKATIME_CACHE_TTL_MS + 1000,
    );
    expect(rateLimited.connected).toBe(true);
    expect(rateLimited.degraded).toBe(true);
    expect(rateLimited.rateLimited).toBe(true);
    expect(rateLimited.stats?.weeklyCodingHours).toBe(20);

    // Network failure -> still degrades gracefully without throwing
    const timedOut = await service.getAnalytics(
      'alice',
      clock + WAKATIME_CACHE_TTL_MS + 2000,
    );
    expect(timedOut.connected).toBe(true);
    expect(timedOut.degraded).toBe(true);
    expect(timedOut.stats?.weeklyCodingHours).toBe(20);
  });

  it('disconnects cleanly by deleting stored encrypted key and cached stats', async () => {
    const mockFetch = jest.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            total_seconds: 36000,
            daily_average: 5400,
            languages: [{ name: 'Python', total_seconds: 36000, percent: 100 }],
            editors: [{ name: 'PyCharm', total_seconds: 36000, percent: 100 }],
          },
        }),
        { status: 200 },
      ),
    );
    const service = new WakaTimeService(
      prisma as unknown as PrismaService,
      configService,
      mockFetch as unknown as typeof fetch,
    );

    await service.connect('alice', 'waka_disconnect_key_123');
    await expect(service.disconnect('alice')).resolves.toEqual({
      connected: false,
      stats: null,
      degraded: false,
    });

    const settings = userStore.get('alice') as Record<string, any>;
    expect(settings.integrations?.wakatime).toBeUndefined();

    // Even if called again immediately, cache is gone and disconnected state is returned
    await expect(service.getAnalytics('alice')).resolves.toEqual({
      connected: false,
      stats: null,
      degraded: false,
    });
  });

  it('protects all SettingsController wakatime endpoints with JwtAuthGuard', () => {
    const settingsService = {} as SettingsService;
    const wakaService = {} as WakaTimeService;
    const controller = new SettingsController(settingsService, wakaService);
    expect(controller).toBeDefined();

    for (const method of ['getWakaTimeAnalytics', 'connectWakaTime', 'disconnectWakaTime'] as const) {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        SettingsController.prototype[method],
      );
      expect(guards).toBeDefined();
    }
  });
});
