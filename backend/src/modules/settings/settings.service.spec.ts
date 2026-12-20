import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsController } from './settings.controller';
import { isWeeklyDigestOptedIn, SettingsService } from './settings.service';
import {
  signDigestUnsubscribeToken,
  verifyDigestUnsubscribeToken,
} from './digest-unsubscribe-token';

describe('SettingsService', () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    userSettings: {
      upsert: jest.fn(),
    },
  };
  const configService = {
    get: jest.fn((key: string) => {
      if (key === 'DIGEST_UNSUBSCRIBE_SECRET') return 'test-unsubscribe-secret';
      return undefined;
    }),
  };

  let service: SettingsService;

  beforeEach(() => {
    jest.resetAllMocks();
    configService.get.mockImplementation((key: string) => {
      if (key === 'DIGEST_UNSUBSCRIBE_SECRET') return 'test-unsubscribe-secret';
      return undefined;
    });
    service = new SettingsService(
      prisma as unknown as PrismaService,
      configService as unknown as ConfigService,
    );
  });

  it('reads only the authenticated user record', async () => {
    prisma.user.findUnique.mockResolvedValue({
      settings: { appearance: { developerTheme: 'nord' } },
      userSettings: null,
    });
    await expect(service.getUserSettings('alice')).resolves.toEqual({
      appearance: { developerTheme: 'nord' },
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'alice' },
      select: { settings: true, userSettings: true },
    });
  });

  it('merges validated palette changes without erasing notifications', async () => {
    prisma.user.findUnique.mockResolvedValue({
      settings: {
        appearance: { theme: 'dark' },
        notifications: { weeklyDigest: false },
      },
    });
    prisma.user.update.mockImplementation(
      ({ data }: { data: { settings: unknown } }) =>
        Promise.resolve({ settings: data.settings }),
    );
    await expect(
      service.updateUserSettings('alice', {
        appearance: { developerTheme: 'dracula', customAccent: '#445a88' },
      }),
    ).resolves.toEqual({
      appearance: {
        theme: 'dark',
        developerTheme: 'dracula',
        customAccent: '#445a88',
      },
      notifications: { weeklyDigest: false },
      privacy: 'public',
    });
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'alice' } }),
    );
    expect(prisma.userSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          weeklyDigest: false,
          emailAlerts: false,
        }),
      }),
    );
  });

  it('rejects accents without 4.5:1 contrast before writing', async () => {
    prisma.user.findUnique.mockResolvedValue({ settings: null });
    await expect(
      service.updateUserSettings('alice', {
        appearance: { customAccent: '#ffffff' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  describe('weekly digest opt-in and signed one-click unsubscribe', () => {
    it('treats unset or false weeklyDigest as not opted in', () => {
      expect(isWeeklyDigestOptedIn(null)).toBe(false);
      expect(isWeeklyDigestOptedIn({ settings: null, userSettings: null })).toBe(
        false,
      );
      expect(
        isWeeklyDigestOptedIn({
          settings: { notifications: { weeklyDigest: false } },
          userSettings: { weeklyDigest: true },
        }),
      ).toBe(false);
      expect(
        isWeeklyDigestOptedIn({
          settings: { notifications: { weeklyDigest: true } },
          userSettings: { weeklyDigest: false },
        }),
      ).toBe(false);
      expect(
        isWeeklyDigestOptedIn({
          settings: { notifications: { weeklyDigest: true } },
          userSettings: { weeklyDigest: true },
        }),
      ).toBe(true);
    });

    it('immediately opts out a user with a valid signed unsubscribe token', async () => {
      const token = service.createWeeklyDigestUnsubscribeToken('alice');
      prisma.user.findUnique.mockResolvedValue({
        id: 'alice',
        settings: {
          appearance: { theme: 'dark' },
          notifications: { weeklyDigest: true, battleChallenges: true },
        },
      });
      prisma.user.update.mockResolvedValue({ settings: {} });

      const result = await service.unsubscribeWithToken(token);

      expect(result).toEqual({
        unsubscribed: true,
        type: 'weekly_digest',
        userId: 'alice',
        message: 'You have been unsubscribed from CodePulse weekly digest emails.',
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'alice' },
        data: {
          settings: {
            appearance: { theme: 'dark' },
            notifications: { weeklyDigest: false, battleChallenges: true },
          },
        },
        select: { settings: true },
      });
      expect(prisma.userSettings.upsert).toHaveBeenCalledWith({
        where: { userId: 'alice' },
        create: { userId: 'alice', weeklyDigest: false, emailAlerts: false },
        update: { weeklyDigest: false, emailAlerts: false },
      });
    });

    it('rejects tampered, malformed, and expired unsubscribe tokens', async () => {
      const token = service.createWeeklyDigestUnsubscribeToken('alice');
      const [payload, sig] = token.split('.');
      const tampered = `${payload}.${sig.slice(0, -2)}aa`;

      await expect(service.unsubscribeWithToken(tampered)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(
        service.unsubscribeWithToken('not-a-valid-token'),
      ).rejects.toBeInstanceOf(BadRequestException);

      const expired = signDigestUnsubscribeToken(
        'alice',
        'test-unsubscribe-secret',
        { nowSeconds: 1000, ttlSeconds: 10 },
      );
      expect(() =>
        verifyDigestUnsubscribeToken(expired, 'test-unsubscribe-secret', 2000),
      ).toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when unsubscribing a non-existent user', async () => {
      const token = service.createWeeklyDigestUnsubscribeToken('ghost');
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.unsubscribeWithToken(token)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('SettingsController unsubscribe endpoints', () => {
    it('keeps GET/PUT settings guarded by JwtAuthGuard and exposes public signed GET/POST unsubscribe routes', async () => {
      const controller = new SettingsController(service);
      const classGuards = Reflect.getMetadata(
        GUARDS_METADATA,
        SettingsController,
      );
      const getSettingsGuards = Reflect.getMetadata(
        GUARDS_METADATA,
        SettingsController.prototype.getSettings,
      );
      const unsubGetGuards = Reflect.getMetadata(
        GUARDS_METADATA,
        SettingsController.prototype.unsubscribeGet,
      );
      const unsubPostGuards = Reflect.getMetadata(
        GUARDS_METADATA,
        SettingsController.prototype.unsubscribePost,
      );

      expect(classGuards).toBeUndefined();
      expect(getSettingsGuards).toBeDefined();
      expect(unsubGetGuards).toBeUndefined();
      expect(unsubPostGuards).toBeUndefined();

      const token = service.createWeeklyDigestUnsubscribeToken('alice');
      prisma.user.findUnique.mockResolvedValue({
        id: 'alice',
        settings: { notifications: { weeklyDigest: true } },
      });
      prisma.user.update.mockResolvedValue({ settings: {} });

      await expect(controller.unsubscribeGet(token)).resolves.toMatchObject({
        unsubscribed: true,
        userId: 'alice',
      });
      await expect(
        controller.unsubscribePost(undefined, { token }),
      ).resolves.toMatchObject({
        unsubscribed: true,
        userId: 'alice',
      });
      await expect(controller.unsubscribeGet('')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('Stack Overflow Account Linking (#8409)', () => {
    it('validates, stores, reads, and unlinks Stack Overflow account IDs', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'alice',
        settings: { appearance: { theme: 'dark' } },
      });
      prisma.user.update.mockResolvedValue({
        settings: {
          appearance: { theme: 'dark' },
          integrations: { stackOverflowUserId: '22656' },
        },
      });

      await expect(
        service.setStackOverflowLink('alice', 'not-numeric'),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.setStackOverflowLink('alice', '  22656 '),
      ).resolves.toEqual({ stackOverflowUserId: '22656' });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'alice' },
        data: {
          settings: {
            appearance: { theme: 'dark' },
            integrations: { stackOverflowUserId: '22656' },
          },
        },
        select: { settings: true },
      });

      prisma.user.findUnique.mockResolvedValue({
        id: 'alice',
        settings: {
          appearance: { theme: 'dark' },
          integrations: { stackOverflowUserId: '22656' },
        },
      });
      await expect(service.getStackOverflowLink('alice')).resolves.toEqual({
        stackOverflowUserId: '22656',
      });

      // Unlinking removes the stored id cleanly
      await expect(service.setStackOverflowLink('alice', null)).resolves.toEqual({
        stackOverflowUserId: null,
      });
      expect(prisma.user.update).toHaveBeenLastCalledWith({
        where: { id: 'alice' },
        data: {
          settings: {
            appearance: { theme: 'dark' },
            integrations: {},
          },
        },
        select: { settings: true },
      });
    });
  });
});
