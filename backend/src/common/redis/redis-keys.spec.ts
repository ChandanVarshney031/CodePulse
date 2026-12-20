import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  REDIS_KEY_REGISTRY,
  RedisKeys,
  auditRedisTtlInSource,
  buildRedisKey,
} from './redis-keys';

function walkTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      results.push(...walkTsFiles(full));
    } else if (
      entry.endsWith('.ts') &&
      !entry.endsWith('.spec.ts') &&
      !entry.endsWith('.test.ts') &&
      !entry.endsWith('.d.ts')
    ) {
      results.push(full);
    }
  }
  return results;
}

describe('RedisKeys helper & TTL policy verification', () => {
  it('builds backward-compatible keys without ad-hoc concatenation bugs', () => {
    expect(buildRedisKey('github:developer:', 'OctoCat')).toBe(
      'github:developer:OctoCat',
    );
    expect(RedisKeys.githubDeveloper('OctoCat')).toBe(
      'github:developer:octocat',
    );
    expect(RedisKeys.githubStale('github:developer:octocat')).toBe(
      'github:stale:github:developer:octocat',
    );
    expect(RedisKeys.leaderboardGlobal(undefined, 20)).toBe(
      'leaderboard:global:first:20',
    );
    expect(RedisKeys.leaderboardFriends('octocat', 'c1', 10)).toBe(
      'leaderboard:friends:octocat:c1:10',
    );
    expect(RedisKeys.githubNetwork('octocat')).toBe('github_network:octocat');
    expect(RedisKeys.oauthGithubState('abc123')).toBe('oauth:gh:state:abc123');
    expect(RedisKeys.leaderboardCountryRatingZset('United States')).toBe(
      'leaderboard:country:united_states:rating',
    );
    expect(RedisKeys.blacklistToken('hash1')).toBe('blacklist:hash1');
    expect(RedisKeys.blacklistFamily('fam1')).toBe('blacklist:family:fam1');
    expect(RedisKeys.idempotency('req-1')).toBe('idempotency:req-1');
    expect(RedisKeys.rateLimitTokenBucket('k1')).toBe('ratelimit:tb:k1');
    expect(RedisKeys.rateLimitSlidingWindow('k1')).toBe('ratelimit:sw:k1');
    expect(RedisKeys.dlqTotal()).toBe('{codepulse-dlq}:total');

    expect(() => buildRedisKey('oauth', '   ')).toThrow();
    expect(() => buildRedisKey('oauth', 'bad\nkey')).toThrow();
  });

  it('documents every registered key prefix with owner and TTL metadata', () => {
    expect(REDIS_KEY_REGISTRY.length).toBeGreaterThanOrEqual(20);
    const seenPrefixes = new Set<string>();
    for (const entry of REDIS_KEY_REGISTRY) {
      expect(entry.prefix.trim().length).toBeGreaterThan(0);
      expect(entry.owner.trim().length).toBeGreaterThan(0);
      expect(entry.purpose.trim().length).toBeGreaterThan(0);
      expect(entry.ttl.trim().length).toBeGreaterThan(0);
      expect(seenPrefixes.has(entry.prefix)).toBe(false);
      seenPrefixes.add(entry.prefix);
    }
  });

  it('detects Redis or CacheManager .set() writes created without an explicit TTL', () => {
    const missingRedisTtl = `
      await client.set('oauth:gh:state:abc', JSON.stringify(payload));
    `;
    const missingCacheTtl = `
      await this.cacheManager.set('leaderboard:global:first:20', result);
    `;
    const validCalls = `
      await client.set('oauth:gh:state:abc', JSON.stringify(payload), 'EX', 300);
      await this.cacheManager.set('leaderboard:global:first:20', result, 300000);
      await this.redis.set('github:stale:key', raw, 'PX', ttlMs);
    `;

    expect(
      auditRedisTtlInSource(missingRedisTtl, 'backend/src/modules/example.ts'),
    ).toHaveLength(1);
    expect(
      auditRedisTtlInSource(missingCacheTtl, 'backend/src/modules/example.ts'),
    ).toHaveLength(1);
    expect(
      auditRedisTtlInSource(validCalls, 'backend/src/modules/example.ts'),
    ).toHaveLength(0);
  });

  it('ensures no production file in backend/src writes Redis or Cache keys without TTL', () => {
    const backendSrcDir = join(__dirname, '..', '..');
    const backendRoot = join(backendSrcDir, '..');
    const repoRoot = join(backendRoot, '..');
    const files = walkTsFiles(backendSrcDir);

    const allViolations = files.flatMap((file) => {
      const normalized = relative(repoRoot, file).replace(/\\/g, '/');
      const content = readFileSync(file, 'utf8');
      return auditRedisTtlInSource(content, normalized);
    });

    expect(allViolations).toEqual([]);
  });

  it('documents every registered prefix in docs/redis-keys.md', () => {
    const docsPath = join(__dirname, '..', '..', '..', '..', 'docs', 'redis-keys.md');
    const docsText = readFileSync(docsPath, 'utf8');
    for (const entry of REDIS_KEY_REGISTRY) {
      expect(docsText).toContain(`\`${entry.prefix}\``);
    }
  });
});
