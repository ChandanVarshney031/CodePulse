import { generateKeyPairSync, sign } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CodePulsePublicClient,
  DISCORD_SLASH_COMMANDS,
  DiscordBotHandler,
  PerUserRateLimiter,
  createDiscordBotServer,
  verifyDiscordSignature,
} from './index';
import {
  DISCORD_EPHEMERAL_FLAG,
  DISCORD_INTERACTION_TYPE,
  DISCORD_RESPONSE_TYPE,
} from './types';

function makeLinkedProfile(username: string, level: number, xp: number, rank: number) {
  return {
    linked: true,
    discordUserId: username === 'octocat' ? '111111111111111111' : '222222222222222222',
    discordUsername: `${username}_dc`,
    profileUrl: `https://code-pulse-three.vercel.app/profile/${username}`,
    user: {
      id: `id-${username}`,
      username,
      name: username === 'octocat' ? 'The Octocat' : 'Linus Torvalds',
      avatar: 'https://avatars.githubusercontent.com/u/583231',
      rating: {
        overall: 94,
        level,
        xp,
        xpToNextLevel: 20000,
        rank,
        totalDevelopers: 12500,
        tier: 'DIAMOND',
      },
      stats: {
        totalCommits: 1840,
        totalPRs: 96,
        totalIssues: 42,
        totalReviews: 78,
        totalStars: 2450,
        totalRepos: 24,
        followers: 1280,
        streak: 14,
        longestStreak: 32,
      },
      battleRating: { elo: 1580, seasonNumber: 3 },
      languages: [{ name: 'TypeScript', percentage: 68 }],
    },
  };
}

describe('CodePulse Discord Bot', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('defines /rank, /stats, and /battle slash commands', () => {
    expect(DISCORD_SLASH_COMMANDS.map((c) => c.name)).toEqual([
      'rank',
      'stats',
      'battle',
    ]);
  });

  it('verifies Discord Ed25519 request signatures and rejects tampering', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const spki = publicKey.export({ format: 'der', type: 'spki' });
    const rawPublicKeyHex = Buffer.from(spki).subarray(-32).toString('hex');

    const timestamp = '1797700000';
    const rawBody = JSON.stringify({ type: 1 });
    const sigHex = sign(null, Buffer.from(timestamp + rawBody), privateKey).toString('hex');

    expect(
      verifyDiscordSignature({
        publicKeyHex: rawPublicKeyHex,
        signatureHex: sigHex,
        timestamp,
        rawBody,
      }),
    ).toBe(true);

    expect(
      verifyDiscordSignature({
        publicKeyHex: rawPublicKeyHex,
        signatureHex: sigHex,
        timestamp,
        rawBody: JSON.stringify({ type: 2 }),
      }),
    ).toBe(false);
  });

  it('returns rich level, XP, and rank embeds for linked users and helpful messages for unlinked users', async () => {
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/lookup/111111111111111111')) {
        return {
          ok: true,
          json: async () => ({ success: true, data: makeLinkedProfile('octocat', 28, 18450, 4) }),
        } as Response;
      }
      if (url.includes('/lookup/222222222222222222')) {
        return {
          ok: true,
          json: async () => ({ success: true, data: makeLinkedProfile('torvalds', 35, 29000, 1) }),
        } as Response;
      }
      if (url.includes('/lookup/333333333333333333')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              linked: false,
              discordUserId: '333333333333333333',
              linkUrl: 'https://code-pulse-three.vercel.app/settings?tab=integrations',
            },
          }),
        } as Response;
      }
      if (url.includes('/battles/head-to-head')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { user1Wins: 3, user2Wins: 1, draws: 0, totalMatches: 4 },
          }),
        } as Response;
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    }) as unknown as typeof fetch;

    const client = new CodePulsePublicClient(
      'https://api.codepulse.test/api/v1',
      'https://code-pulse-three.vercel.app',
    );
    const handler = new DiscordBotHandler(client, new PerUserRateLimiter(10, 60_000));

    // /rank linked
    const rankLinked = await handler.handleInteraction({
      id: 'i1',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '111111111111111111', username: 'octo_dc' } },
      data: { name: 'rank' },
    });
    const rankEmbed = rankLinked.data?.embeds?.[0];
    expect(rankEmbed?.title).toContain('@octocat');
    expect(rankEmbed?.fields?.find((f) => f.name === 'Level')?.value).toContain('28');
    expect(rankEmbed?.fields?.find((f) => f.name === 'Rank')?.value).toContain('#4');
    expect(rankEmbed?.fields?.find((f) => f.name === 'XP')?.value).toContain('18,450');

    // /rank unlinked
    const rankUnlinked = await handler.handleInteraction({
      id: 'i2',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '333333333333333333', username: 'newcomer' } },
      data: { name: 'rank' },
    });
    expect(rankUnlinked.data?.flags).toBe(DISCORD_EPHEMERAL_FLAG);
    expect(rankUnlinked.data?.embeds?.[0]?.title).toBe('Discord Account Not Linked');
    expect(rankUnlinked.data?.embeds?.[0]?.description).toContain('settings?tab=integrations');

    // /stats linked
    const statsLinked = await handler.handleInteraction({
      id: 'i3',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '111111111111111111', username: 'octo_dc' } },
      data: { name: 'stats' },
    });
    const statsEmbed = statsLinked.data?.embeds?.[0];
    expect(statsEmbed?.description).toContain('Level **28**');
    expect(statsEmbed?.description).toContain('18,450 XP');
    expect(statsEmbed?.description).toContain('Rank **#4**');
    expect(statsEmbed?.fields?.find((f) => f.name === 'Commits')?.value).toBe('1,840');
    expect(statsEmbed?.fields?.find((f) => f.name === 'Top Languages')?.value).toContain('TypeScript');

    // /battle linked vs linked
    const battleLinked = await handler.handleInteraction({
      id: 'i4',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '111111111111111111', username: 'octo_dc' } },
      data: {
        name: 'battle',
        options: [
          { name: 'opponent', type: 6, value: '222222222222222222' },
          { name: 'category', type: 3, value: 'Algorithms' },
        ],
      },
    });
    const battleEmbed = battleLinked.data?.embeds?.[0];
    expect(battleEmbed?.title).toContain('@octocat vs @torvalds');
    expect(battleEmbed?.description).toContain('Algorithms');
    expect(battleEmbed?.fields?.find((f) => f.name === 'Head-to-Head Record')?.value).toBe(
      '3W - 1L - 0D',
    );

    // /battle against unlinked opponent
    const battleUnlinked = await handler.handleInteraction({
      id: 'i5',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '111111111111111111', username: 'octo_dc' } },
      data: {
        name: 'battle',
        options: [{ name: 'opponent', type: 6, value: '333333333333333333' }],
      },
    });
    expect(battleUnlinked.data?.flags).toBe(DISCORD_EPHEMERAL_FLAG);
    expect(battleUnlinked.data?.embeds?.[0]?.description).toContain('<@333333333333333333>');
  });

  it('enforces per-user rate limiting cleanly without blocking other users', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { linked: false, discordUserId: '111111111111111111' },
      }),
    })) as unknown as typeof fetch;

    const client = new CodePulsePublicClient('https://api.codepulse.test/api/v1');
    const limiter = new PerUserRateLimiter(2, 60_000);
    const handler = new DiscordBotHandler(client, limiter);

    await handler.handleInteraction({
      id: 'r1',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '111111111111111111', username: 'u1' } },
      data: { name: 'rank' },
    });
    await handler.handleInteraction({
      id: 'r2',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '111111111111111111', username: 'u1' } },
      data: { name: 'rank' },
    });

    const throttled = await handler.handleInteraction({
      id: 'r3',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '111111111111111111', username: 'u1' } },
      data: { name: 'rank' },
    });
    expect(throttled.data?.flags).toBe(DISCORD_EPHEMERAL_FLAG);
    expect(throttled.data?.embeds?.[0]?.title).toBe('Rate Limit Reached');

    // Different user is still permitted
    const otherUser = await handler.handleInteraction({
      id: 'r4',
      type: DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND,
      member: { user: { id: '222222222222222222', username: 'u2' } },
      data: { name: 'rank' },
    });
    expect(otherUser.data?.embeds?.[0]?.title).not.toBe('Rate Limit Reached');
  });

  it('HTTP interactions server rejects invalid signatures and handles PING/PONG', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const spki = publicKey.export({ format: 'der', type: 'spki' });
    const rawPublicKeyHex = Buffer.from(spki).subarray(-32).toString('hex');

    const handler = new DiscordBotHandler(
      new CodePulsePublicClient('https://api.codepulse.test/api/v1'),
      new PerUserRateLimiter(),
    );
    const server = createDiscordBotServer({
      publicKeyHex: rawPublicKeyHex,
      handler,
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;

    try {
      const badRes = await fetch(`http://127.0.0.1:${port}/interactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Signature-Ed25519': '0'.repeat(128),
          'X-Signature-Timestamp': '1797700000',
        },
        body: JSON.stringify({ id: 'p1', type: DISCORD_INTERACTION_TYPE.PING }),
      });
      expect(badRes.status).toBe(401);

      const pingBody = JSON.stringify({ id: 'p2', type: DISCORD_INTERACTION_TYPE.PING });
      const ts = '1797700001';
      const sig = sign(null, Buffer.from(ts + pingBody), privateKey).toString('hex');

      const okRes = await fetch(`http://127.0.0.1:${port}/interactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Signature-Ed25519': sig,
          'X-Signature-Timestamp': ts,
        },
        body: pingBody,
      });
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toEqual({ type: DISCORD_RESPONSE_TYPE.PONG });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });
});
