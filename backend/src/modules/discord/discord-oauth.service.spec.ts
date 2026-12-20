import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { DiscordOAuthService } from './discord-oauth.service';
import type { PrismaService } from '../../prisma/prisma.service';

function makeMockPrisma() {
  return {
    discordLink: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
  } as unknown as PrismaService;
}

function makeConfig(overrides: Record<string, string> = {}) {
  const map: Record<string, string> = {
    DISCORD_CLIENT_ID: 'discord-client-123',
    DISCORD_CLIENT_SECRET: 'discord-secret-xyz',
    DISCORD_CALLBACK_URL: 'https://api.codepulse.test/api/v1/integrations/discord/oauth/callback',
    DISCORD_OAUTH_STATE_SECRET: 'test-discord-oauth-secret-value',
    FRONTEND_URL: 'https://codepulse.test',
    ...overrides,
  };
  return {
    get: (key: string) => map[key],
  } as unknown as ConfigService;
}

function makeMockRes() {
  const cookies: Record<string, { value: string; options: unknown }> = {};
  const cleared: string[] = [];
  const res = {
    cookie: jest.fn((name: string, value: string, options: unknown) => {
      cookies[name] = { value, options };
    }),
    clearCookie: jest.fn((name: string) => {
      cleared.push(name);
    }),
    cookies,
    cleared,
  };
  return res as unknown as Response & {
    cookies: typeof cookies;
    cleared: typeof cleared;
  };
}

describe('DiscordOAuthService', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('issues single-use signed state bound to userId and rejects replay or mismatch', async () => {
    const prisma = makeMockPrisma();
    const service = new DiscordOAuthService(prisma, makeConfig());
    const req = { secure: true, headers: {} } as unknown as Request;
    const res = makeMockRes();

    const issued = await service.issueState('user-1');
    service.attachStateCookie(req, res, issued.cookieValue, issued.ttlMs);

    expect(res.cookies['__Host-discord_oauth_state']).toBeDefined();
    const authorizeUrl = new URL(service.buildAuthorizeUrl(issued.state));
    expect(authorizeUrl.origin).toBe('https://discord.com');
    expect(authorizeUrl.searchParams.get('scope')).toBe('identify');
    expect(authorizeUrl.searchParams.get('state')).toBe(issued.state);

    // Mismatched state fails without consuming the real one or fails verification
    await expect(
      service.verifyAndConsumeState({
        state: 'wrong-state',
        cookieValue: issued.cookieValue,
        expectedUserId: 'user-1',
      }),
    ).rejects.toThrow(UnauthorizedException);

    // Different user cannot use someone else's state
    await expect(
      service.verifyAndConsumeState({
        state: issued.state,
        cookieValue: issued.cookieValue,
        expectedUserId: 'user-2',
      }),
    ).rejects.toThrow(UnauthorizedException);

    // Replay after single consumption is rejected
    const second = await service.issueState('user-1');
    const verified = await service.verifyAndConsumeState({
      state: second.state,
      cookieValue: second.cookieValue,
      expectedUserId: 'user-1',
    });
    expect(verified.userId).toBe('user-1');

    await expect(
      service.verifyAndConsumeState({
        state: second.state,
        cookieValue: second.cookieValue,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects expired OAuth states', async () => {
    const prisma = makeMockPrisma();
    const service = new DiscordOAuthService(prisma, makeConfig());
    const issued = await service.issueState('user-1', 10);

    await new Promise((r) => setTimeout(r, 25));

    await expect(
      service.verifyAndConsumeState({
        state: issued.state,
        cookieValue: issued.cookieValue,
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('completes OAuth callback, stores link, and rejects claiming another user Discord ID', async () => {
    const prisma = makeMockPrisma();
    const service = new DiscordOAuthService(prisma, makeConfig());
    const req = { secure: false, headers: {} } as unknown as Request;
    const res = makeMockRes();

    const issued = await service.issueState('user-1');
    (req as unknown as { headers: { cookie: string } }).headers.cookie =
      `discord_oauth_state=${encodeURIComponent(issued.cookieValue)}`;

    globalThis.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'discord-access-tok' }),
      } as unknown as globalThis.Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: '123456789012345678',
          username: 'octodev',
          global_name: 'Octo Dev',
          avatar: 'avatarhash',
        }),
      } as unknown as globalThis.Response);

    (prisma.discordLink.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (prisma.discordLink.upsert as jest.Mock).mockResolvedValueOnce({
      userId: 'user-1',
      discordUserId: '123456789012345678',
      discordUsername: 'octodev',
      discordGlobalName: 'Octo Dev',
      discordAvatar: 'avatarhash',
      linkedAt: new Date('2026-12-19T10:00:00.000Z'),
    });

    const linked = await service.completeOAuthCallback({
      req,
      res,
      code: 'auth-code-1',
      state: issued.state,
      expectedUserId: 'user-1',
    });

    expect(linked).toEqual({
      linked: true,
      discordUserId: '123456789012345678',
      discordUsername: 'octodev',
      discordGlobalName: 'Octo Dev',
      discordAvatar: 'avatarhash',
      linkedAt: '2026-12-19T10:00:00.000Z',
    });

    // Reject if Discord ID is already linked to a different user
    (prisma.discordLink.findUnique as jest.Mock).mockResolvedValueOnce({
      userId: 'user-other',
      discordUserId: '123456789012345678',
    });

    await expect(
      service.linkDiscordIdentity('user-1', {
        id: '123456789012345678',
        username: 'octodev',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('revokes Discord link and handles public lookup for linked and unlinked IDs', async () => {
    const prisma = makeMockPrisma();
    const service = new DiscordOAuthService(prisma, makeConfig());

    (prisma.discordLink.deleteMany as jest.Mock).mockResolvedValueOnce({
      count: 1,
    });
    const revoked = await service.revokeLink('user-1');
    expect(revoked).toEqual({ linked: false, revoked: true });

    // Unlinked Discord lookup returns helpful link prompt
    (prisma.discordLink.findUnique as jest.Mock).mockResolvedValueOnce(null);
    const unlinked = await service.lookupByDiscordUserId('123456789012345678');
    expect(unlinked.linked).toBe(false);
    expect(unlinked.linkUrl).toBe('https://codepulse.test/settings?tab=integrations');

    // Linked Discord lookup returns public developer rating/stats without credentials
    (prisma.discordLink.findUnique as jest.Mock).mockResolvedValueOnce({
      discordUserId: '123456789012345678',
      discordUsername: 'octodev',
      user: {
        id: 'user-1',
        username: 'octocat',
        name: 'The Octocat',
        avatar: 'https://avatars.githubusercontent.com/u/583231',
        bio: 'Developer',
        joinedAt: new Date('2024-01-01T00:00:00.000Z'),
        deletedAt: null,
        passwordHash: 'SECRET_HASH',
        authEmail: 'secret@example.com',
        rating: {
          overall: 94,
          level: 28,
          xp: 18450,
          xpToNextLevel: 20000,
          rank: 4,
          totalDevelopers: 12500,
          tier: 'DIAMOND',
          growthScore: 88,
        },
        stats: {
          totalCommits: 1840,
          totalPRs: 96,
          totalIssues: 42,
          totalReviews: 78,
          totalStars: 2450,
          totalForks: 310,
          totalRepos: 24,
          followers: 1280,
          streak: 14,
          longestStreak: 32,
        },
        battleRating: { elo: 1580, seasonNumber: 3 },
        languages: [{ name: 'TypeScript', percentage: 64, color: '#3178c6' }],
      },
    });

    const found = await service.lookupByDiscordUserId('123456789012345678');
    expect(found.linked).toBe(true);
    expect(found.user?.username).toBe('octocat');
    expect(found.user?.rating?.level).toBe(28);
    expect(found.user?.rating?.xp).toBe(18450);
    expect(found.user?.rating?.rank).toBe(4);
    expect((found.user as Record<string, unknown>)?.passwordHash).toBeUndefined();
    expect((found.user as Record<string, unknown>)?.authEmail).toBeUndefined();

    // Invalid Discord ID format throws BadRequestException
    await expect(service.lookupByDiscordUserId('not-an-id')).rejects.toThrow(
      BadRequestException,
    );
  });
});
