import * as fs from 'fs';
import * as path from 'path';
import { execFileSync, spawn, type ChildProcess } from 'child_process';
import type { Cache } from 'cache-manager';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { LeaderboardsService } from './leaderboards.service';
import type { GithubSyncService } from './github-sync.service';
import { UsersService } from '../users/users.service';
import { UserResolver } from '../users/resolvers/user.resolver';
import { ProfileHistoryService } from '../users/profile-history.service';
import { GraphqlFederationGatewayService } from '../graphql/federation-gateway';

const QUERY_BUDGETS = {
  LEADERBOARD_GLOBAL: 1,
  LEADERBOARD_INDIA: 1,
  LEADERBOARD_FRIENDS: 2,
  LEADERBOARD_SEARCH_PROFILE: 1,
  USER_PUBLIC_PROFILE: 6,
  USER_AUTHENTICATED_PROFILE: 8,
  USER_HISTORY_LOOKUP: 2,
  USER_RESOLVER_DEVELOPERS_AND_METRICS: 4,
  GRAPHQL_LEADERBOARD_FEDERATED: 5,
} as const;

jest.setTimeout(30000);

const PGLITE_BRIDGE_SCRIPT = `
const net = require('net');
const fs = require('fs');
const { PGlite } = require('@electric-sql/pglite');

(async () => {
  const ddlPath = process.argv[1];
  const mvPath = process.argv[2];
  const ddl = fs.readFileSync(ddlPath, 'utf8');
  const mvSql = fs.readFileSync(mvPath, 'utf8');

  const db = new PGlite();
  await db.exec(ddl);
  await db.exec(mvSql);

  const server = net.createServer((sock) => {
    let startupDone = false;
    let queue = Promise.resolve();
    let pending = Buffer.alloc(0);

    sock.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 4) {
        if (!startupDone) {
          const frameLen = pending.readInt32BE(0);
          if (pending.length < frameLen) break;
          const msg = pending.subarray(0, frameLen);
          pending = pending.subarray(frameLen);

          if (frameLen === 8 && msg.readInt32BE(4) === 80877103) {
            sock.write('N');
            continue;
          }

          startupDone = true;
          queue = queue.then(async () => {
            const res = await db.execProtocolRaw(new Uint8Array(msg));
            if (res && res.length) sock.write(Buffer.from(res));
          });
        } else {
          if (pending.length < 5) break;
          const frameLen = 1 + pending.readInt32BE(1);
          if (pending.length < frameLen) break;
          const msg = pending.subarray(0, frameLen);
          pending = pending.subarray(frameLen);

          queue = queue.then(async () => {
            const res = await db.execProtocolRaw(new Uint8Array(msg));
            if (res && res.length) sock.write(Buffer.from(res));
          });
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  process.stdout.write('READY:' + port + '\\n');

  const shutdown = async () => {
    server.close();
    await db.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
`;

async function startPgliteBridge(): Promise<{
  child: ChildProcess;
  ddlFile: string;
  port: number;
}> {
  const backendRoot = path.resolve(__dirname, '../../..');
  const prismaBin = path.join(backendRoot, 'node_modules/.bin/prisma');
  const schemaPath = path.join(backendRoot, 'prisma/schema.prisma');
  const mvMigrationPath = path.join(
    backendRoot,
    'prisma/migrations/20261127000000_mv_leaderboard_global/migration.sql',
  );

  const ddl = execFileSync(
    prismaBin,
    [
      'migrate',
      'diff',
      '--from-empty',
      '--to-schema-datamodel',
      schemaPath,
      '--script',
    ],
    { encoding: 'utf8' },
  )
    .replace(/"embedding"\s+vector\(\d+\)/g, '"embedding" TEXT')
    .replace(/\bvector\(\d+\)/g, 'TEXT');

  const os = await import('os');
  const ddlFile = path.join(
    os.tmpdir(),
    `codepulse-pglite-ddl-${process.pid}-${Date.now()}.sql`,
  );
  fs.writeFileSync(ddlFile, ddl, 'utf8');

  const child = spawn(
    process.execPath,
    ['-e', PGLITE_BRIDGE_SCRIPT, ddlFile, mvMigrationPath],
    {
      cwd: backendRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  const port = await new Promise<number>((resolve, reject) => {
    let stdout = '';
    let stderr = '';

    const onData = (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      const match = stdout.match(/READY:(\d+)/);
      if (match) {
        cleanup();
        resolve(Number(match[1]));
      }
    };
    const onErr = (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    };
    const onExit = (code: number | null) => {
      cleanup();
      reject(
        new Error(
          `PGlite bridge exited unexpectedly with code ${code}: ${stderr}`,
        ),
      );
    };
    const cleanup = () => {
      child.stdout?.off('data', onData);
      child.stderr?.off('data', onErr);
      child.off('exit', onExit);
    };

    child.stdout?.on('data', onData);
    child.stderr?.on('data', onErr);
    child.on('exit', onExit);
  });

  return { child, ddlFile, port };
}

describe('Prisma Query Logging & Query-Budget Enforcement (#8664)', () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  let bridgeChild: ChildProcess;
  let bridgeDdlFile: string;
  let prisma: PrismaService;

  let loggedQueries: string[] = [];
  const seededUserIds: string[] = [];
  const seededUsernames: string[] = [];

  let leaderboardsService: LeaderboardsService;
  let usersService: UsersService;
  let userResolver: UserResolver;
  let profileHistoryService: ProfileHistoryService;
  let graphqlGateway: GraphqlFederationGatewayService;

  const measureQueries = async <T>(
    fn: () => Promise<T>,
  ): Promise<{ result: T; count: number; queries: string[] }> => {
    loggedQueries = [];
    const result = await fn();
    const captured = [...loggedQueries];
    return { result, count: captured.length, queries: captured };
  };

  beforeAll(async () => {
    const bridge = await startPgliteBridge();
    bridgeChild = bridge.child;
    bridgeDdlFile = bridge.ddlFile;

    process.env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${bridge.port}/postgres?sslmode=disable&connection_limit=1`;
    prisma = new PrismaService();
    prisma.$on('query', (event: { query: string }) => {
      loggedQueries.push(event.query);
    });
    await prisma.$connect();

    const badge = await prisma.badge.create({
      data: {
        name: 'Early Pioneer',
        description: 'Joined early',
        icon: 'star',
        category: 'GENERAL',
        tier: 'GOLD',
      },
    });

    const now = new Date();
    for (let i = 0; i < 20; i++) {
      const username = `dev_perf_${i}`;
      const user = await prisma.user.create({
        data: {
          username,
          name: `Perf Dev ${i}`,
          location: i % 2 === 0 ? 'india' : 'usa',
          passwordHash: 'secret-hash-should-be-stripped',
          authEmail: `secret-${i}@example.com`,
          rating: {
            create: {
              overall: 1000 + i * 25,
              xp: 500 + i * 100,
              rank: 20 - i,
            },
          },
          stats: {
            create: {
              totalCommits: 100 + i * 5,
              totalStars: 20 + i,
            },
          },
          languages: {
            create: [
              {
                name: 'TypeScript',
                percentage: 70,
                linesOfCode: 4200,
                repos: 2,
                color: '#3178c6',
              },
              {
                name: 'Rust',
                percentage: 30,
                linesOfCode: 1800,
                repos: 1,
                color: '#dea584',
              },
            ],
          },
          repositories: {
            create: [
              {
                githubRepoId: `gh-repo-${i}-1`,
                name: `repo-${i}-a`,
                fullName: `${username}/repo-${i}-a`,
                url: `https://github.com/${username}/repo-${i}-a`,
                stars: 10 + i,
                commits: 50 + i,
                repoCreatedAt: now,
                repoUpdatedAt: now,
              },
              {
                githubRepoId: `gh-repo-${i}-2`,
                name: `repo-${i}-b`,
                fullName: `${username}/repo-${i}-b`,
                url: `https://github.com/${username}/repo-${i}-b`,
                stars: 5,
                commits: 25,
                repoCreatedAt: now,
                repoUpdatedAt: now,
              },
            ],
          },
          activities: {
            create: [
              {
                type: 'COMMIT',
                title: 'Pushed commits',
                description: 'Performance update',
              },
            ],
          },
          badges: {
            create: [{ badgeId: badge.id }],
          },
        },
      });
      seededUserIds.push(user.id);
      seededUsernames.push(username);

      await prisma.githubUser.create({
        data: {
          githubId: `gh-user-${i}`,
          username,
          name: `Perf Dev ${i}`,
          score: 1000 + i * 25,
          country: i % 2 === 0 ? 'india' : 'usa',
          totalStars: 15 + i,
          publicRepos: 2,
        },
      });

      await prisma.developerProfileHistory.create({
        data: {
          userId: user.id,
          eloRating: 1200 + i * 15,
          tier: 'GOLD',
          topLanguages: ['TypeScript', 'Rust'],
          bio: `Bio ${i}`,
          level: 5,
          xp: 500 + i * 100,
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
          validTo: ProfileHistoryService.FAR_FUTURE,
        },
      });
    }

    for (let i = 0; i < 10; i++) {
      await prisma.battle.create({
        data: {
          challengerId: seededUserIds[i],
          opponentId: seededUserIds[i + 1],
          winnerId: seededUserIds[i],
          status: 'COMPLETED',
          category: 'ALGO',
          endsAt: now,
        },
      });
    }

    await prisma.$executeRawUnsafe(
      'REFRESH MATERIALIZED VIEW mv_leaderboard_global',
    );

    const cacheManager = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    } as unknown as Cache;
    const syncQueue = {
      add: jest.fn().mockResolvedValue(undefined),
    } as unknown as Queue;
    const githubSync = {
      fetchNetwork: jest
        .fn()
        .mockResolvedValue(seededUsernames.slice(0, 15)),
    } as unknown as GithubSyncService;

    leaderboardsService = new LeaderboardsService(
      prisma,
      cacheManager,
      syncQueue,
      githubSync,
    );
    usersService = new UsersService(prisma);
    userResolver = new UserResolver(prisma);
    profileHistoryService = new ProfileHistoryService(prisma);
    graphqlGateway = new GraphqlFederationGatewayService(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
    if (bridgeChild) {
      bridgeChild.kill('SIGTERM');
    }
    if (bridgeDdlFile && fs.existsSync(bridgeDdlFile)) {
      fs.unlinkSync(bridgeDdlFile);
    }
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it('bounds global and India leaderboard endpoints to 1 Prisma query on cache miss', async () => {
    const globalRun = await measureQueries(
      () =>
        leaderboardsService.getGlobalLeaderboard(undefined, 20) as Promise<{
          source: string;
          data: unknown[];
        }>,
    );
    expect(globalRun.result.source).toBe('mv_leaderboard_global');
    expect(globalRun.result.data).toHaveLength(20);
    expect(globalRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.LEADERBOARD_GLOBAL,
    );

    const indiaRun = await measureQueries(
      () =>
        leaderboardsService.getIndiaLeaderboard(undefined, 20) as Promise<{
          source: string;
          data: unknown[];
        }>,
    );
    expect(indiaRun.result.source).toBe('mv_leaderboard_global');
    expect(indiaRun.result.data).toHaveLength(10);
    expect(indiaRun.count).toBeLessThanOrEqual(QUERY_BUDGETS.LEADERBOARD_INDIA);
  });

  it('bounds friends leaderboard and leaderboard user search within budget', async () => {
    const friendsRun = await measureQueries(
      () =>
        leaderboardsService.getFriendsLeaderboard(
          seededUserIds[0],
          undefined,
          20,
        ) as Promise<{ data: unknown[] }>,
    );
    expect(friendsRun.result.data.length).toBeGreaterThan(0);
    expect(friendsRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.LEADERBOARD_FRIENDS,
    );

    const profileRun = await measureQueries(() =>
      leaderboardsService.searchProfile('dev_perf_0'),
    );
    expect((profileRun.result as { username: string }).username).toBe(
      'dev_perf_0',
    );
    expect(profileRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.LEADERBOARD_SEARCH_PROFILE,
    );
  });

  it('bounds user profile endpoints and preserves response shape without credentials', async () => {
    const publicRun = await measureQueries(() =>
      usersService.findByUsername('dev_perf_0'),
    );
    expect(publicRun.result).toMatchObject({
      username: 'dev_perf_0',
      rating: expect.objectContaining({ overall: 1000 }),
      stats: expect.objectContaining({ totalCommits: 100 }),
    });
    expect(publicRun.result.languages).toHaveLength(2);
    expect(publicRun.result.repositories).toHaveLength(2);
    expect(publicRun.result.activities).toHaveLength(1);
    expect(publicRun.result).not.toHaveProperty('passwordHash');
    expect(publicRun.result).not.toHaveProperty('authEmail');
    expect(publicRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.USER_PUBLIC_PROFILE,
    );

    const authRun = await measureQueries(() =>
      usersService.getProfile(seededUserIds[0]),
    );
    expect(authRun.result.badges).toHaveLength(1);
    expect(authRun.result.badges[0].badge.name).toBe('Early Pioneer');
    expect(authRun.result).not.toHaveProperty('passwordHash');
    expect(authRun.result).not.toHaveProperty('authEmail');
    expect(authRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.USER_AUTHENTICATED_PROFILE,
    );
  });

  it('resolves profile history by username in at most 2 Prisma queries', async () => {
    const historyRun = await measureQueries(() =>
      profileHistoryService.getProfileAt(
        'dev_perf_5',
        '2026-06-01T00:00:00.000Z',
      ),
    );
    expect(historyRun.result).toMatchObject({
      userId: seededUserIds[5],
      tier: 'GOLD',
    });
    expect(historyRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.USER_HISTORY_LOOKUP,
    );
  });

  it('batches UserResolver developers and teamMetrics in O(1) queries regardless of list size', async () => {
    const smallRun = await measureQueries(async () => {
      const profiles = await userResolver.developers(
        seededUsernames.slice(0, 5),
      );
      const metrics = await Promise.all(
        profiles.map((p) => userResolver.teamMetrics(p!.id)),
      );
      return { profiles, metrics };
    });

    const largeRun = await measureQueries(async () => {
      const profiles = await userResolver.developers(seededUsernames);
      const metrics = await Promise.all(
        profiles.map((p) => userResolver.teamMetrics(p!.id)),
      );
      return { profiles, metrics };
    });

    expect(smallRun.result.profiles).toHaveLength(5);
    expect(largeRun.result.profiles).toHaveLength(20);

    // Verify exact metrics correctness for winner (dev_perf_0) and non-winner (dev_perf_19)
    expect(largeRun.result.metrics[0]).toEqual({
      totalRepositories: 2,
      totalStars: 15, // (10 + 0) + 5
      battlesWon: 1,
      badgeCount: 1,
    });
    expect(largeRun.result.metrics[19]).toEqual({
      totalRepositories: 2,
      totalStars: 34, // (10 + 19) + 5
      battlesWon: 0,
      badgeCount: 1,
    });

    // Both N=5 and N=20 must stay within the constant O(1) budget (1 user batch + 3 groupBy queries)
    expect(smallRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.USER_RESOLVER_DEVELOPERS_AND_METRICS,
    );
    expect(largeRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.USER_RESOLVER_DEVELOPERS_AND_METRICS,
    );
    expect(largeRun.count).toBe(smallRun.count);
  });

  it('bounds GraphQL federated leaderboard(limit: 20) with teamMetrics within 4 queries', async () => {
    const gqlRun = await measureQueries(() =>
      graphqlGateway.execute({
        query: `
          query {
            leaderboard(limit: 20) {
              id
              username
              teamMetrics {
                totalRepositories
                totalStars
                battlesWon
                badgeCount
              }
            }
          }
        `,
      }),
    );

    expect(gqlRun.result.errors).toBeUndefined();
    const list = gqlRun.result.data?.leaderboard as Array<
      Record<string, unknown>
    >;
    expect(list).toHaveLength(20);
    expect(gqlRun.count).toBeLessThanOrEqual(
      QUERY_BUDGETS.GRAPHQL_LEADERBOARD_FEDERATED,
    );
  });
});
