/**
 * Centralized Redis & Cache Key Registry and Namespaced Key Builder.
 *
 * Every Redis prefix, owner module, and TTL policy is registered here so keys
 * do not collide across modules and ephemeral entries always carry an expiry.
 */

export interface RedisKeyPolicy {
  prefix: string;
  owner: string;
  purpose: string;
  ttl: string;
  requiresTtl: boolean;
}

export const REDIS_KEY_REGISTRY: readonly RedisKeyPolicy[] = [
  {
    prefix: 'github:developer',
    owner: 'GithubModule (GithubService)',
    purpose: 'Cached GitHub developer analytics summary',
    ttl: '5 minutes (300s)',
    requiresTtl: true,
  },
  {
    prefix: 'github:profile',
    owner: 'GithubModule (GithubService)',
    purpose: 'Cached GitHub user profile metadata',
    ttl: '10 minutes (600s)',
    requiresTtl: true,
  },
  {
    prefix: 'github:repos',
    owner: 'GithubModule (GithubService)',
    purpose: 'Cached user public repositories list',
    ttl: '5 minutes (300s)',
    requiresTtl: true,
  },
  {
    prefix: 'github:events',
    owner: 'GithubModule (GithubService)',
    purpose: 'Cached recent public GitHub events',
    ttl: '3 minutes (180s)',
    requiresTtl: true,
  },
  {
    prefix: 'github:gists',
    owner: 'GithubModule (GithubService)',
    purpose: 'Cached public GitHub gists summary',
    ttl: '5 minutes (300s)',
    requiresTtl: true,
  },
  {
    prefix: 'github:stale',
    owner: 'GithubModule (GithubStaleStore)',
    purpose: 'Long-lived stale-while-revalidate fallback payload',
    ttl: '1 hour (3600s)',
    requiresTtl: true,
  },
  {
    prefix: 'github_network',
    owner: 'LeaderboardsModule (LeaderboardsService)',
    purpose: 'Cached followers/following GitHub handles for friends leaderboard',
    ttl: '24 hours (86400s)',
    requiresTtl: true,
  },
  {
    prefix: 'leaderboard:global',
    owner: 'LeaderboardsModule (LeaderboardsService / MaterializedViewRefreshService)',
    purpose: 'Paginated global leaderboard cache slices & CQRS rating/commits ZSETs',
    ttl: '5–10 minutes (300s–600s) for page slices; persistent for ZSET projections',
    requiresTtl: false,
  },
  {
    prefix: 'leaderboard:india',
    owner: 'LeaderboardsModule (LeaderboardsService / MaterializedViewRefreshService)',
    purpose: 'Paginated India leaderboard cache slices',
    ttl: '5–10 minutes (300s–600s)',
    requiresTtl: true,
  },
  {
    prefix: 'leaderboard:friends',
    owner: 'LeaderboardsModule (LeaderboardsService)',
    purpose: 'Per-user friends leaderboard slice cache',
    ttl: '24 hours (86400s)',
    requiresTtl: true,
  },
  {
    prefix: 'leaderboard:country',
    owner: 'LeaderboardsModule (RedisZsetProjectorService)',
    purpose: 'CQRS country-scoped rating/commits sorted sets',
    ttl: 'Persistent projection (rebuilt via CQRS events)',
    requiresTtl: false,
  },
  {
    prefix: 'oauth:gh:state',
    owner: 'AuthModule (GithubOAuthStateService)',
    purpose: 'Single-use GitHub OAuth anti-CSRF state hash',
    ttl: '5 minutes (300s, configurable via GITHUB_OAUTH_STATE_TTL_MS)',
    requiresTtl: true,
  },
  {
    prefix: 'oauth:code',
    owner: 'AuthModule (OAuthPkceService)',
    purpose: 'Short-lived OAuth PKCE authorization code payload',
    ttl: 'Configured ttlSec (typically 300s)',
    requiresTtl: true,
  },
  {
    prefix: 'oauth:family',
    owner: 'AuthModule (TokenRotationService)',
    purpose: 'Refresh token family state for reuse detection',
    ttl: '7 days (604800s)',
    requiresTtl: true,
  },
  {
    prefix: 'blacklist',
    owner: 'AuthModule (TokenBlacklistService)',
    purpose: 'Revoked JWT token and token-family hashes',
    ttl: 'Remaining token lifetime / 7 days default (604800s)',
    requiresTtl: true,
  },
  {
    prefix: 'session:user',
    owner: 'AuthModule (GdprShredderService)',
    purpose: 'User session cache key purged on GDPR account deletion',
    ttl: 'Session TTL',
    requiresTtl: true,
  },
  {
    prefix: 'auth:token',
    owner: 'AuthModule (GdprShredderService)',
    purpose: 'User auth token cache key purged on GDPR account deletion',
    ttl: 'Token TTL',
    requiresTtl: true,
  },
  {
    prefix: 'user:recent_write',
    owner: 'CommonDb (ReplicaRouter)',
    purpose: 'Read-your-own-writes primary routing sticky window per user',
    ttl: '5 seconds (STICKY_WINDOW_MS)',
    requiresTtl: true,
  },
  {
    prefix: 'ratelimit:tb',
    owner: 'CommonRedis (RedisService)',
    purpose: 'Atomic token-bucket rate limiter state',
    ttl: 'Lua script EX expiry per bucket',
    requiresTtl: true,
  },
  {
    prefix: 'ratelimit:sw',
    owner: 'CommonRedis (RedisService)',
    purpose: 'Atomic sliding-window log rate limiter sorted set',
    ttl: 'Window seconds via Lua EXPIRE',
    requiresTtl: true,
  },
  {
    prefix: 'ratelimit:adaptive',
    owner: 'CommonGuards (AdaptiveThrottlerGuard)',
    purpose: 'IP-reputation adaptive token bucket state',
    ttl: 'Bucket refill window via Lua script',
    requiresTtl: true,
  },
  {
    prefix: 'ratelimit',
    owner: 'CommonGuards (TokenBucketRateLimiterGuard / SlidingRateLimitGuard)',
    purpose: 'Per-IP/endpoint and per-user rate-limit state',
    ttl: '1–15 minutes',
    requiresTtl: true,
  },
  {
    prefix: 'idempotency',
    owner: 'CommonIdempotency (IdempotencyService)',
    purpose: 'RFC-style HTTP request idempotency lock and cached response',
    ttl: '120 seconds default',
    requiresTtl: true,
  },
  {
    prefix: 'crdt:checkpoint',
    owner: 'CollabModule (CrdtCollabService)',
    purpose: 'Compressed CRDT collaborative editor snapshot',
    ttl: '24 hours (86400s)',
    requiresTtl: true,
  },
  {
    prefix: 'broadcast:session',
    owner: 'EsportsModule (BroadcastControllerService)',
    purpose: 'Live esports match broadcast stream session metadata',
    ttl: '2 hours (7200s)',
    requiresTtl: true,
  },
  {
    prefix: 'raid:encounter',
    owner: 'BattlesModule (RaidBossService)',
    purpose: 'Active raid boss battle encounter state',
    ttl: '1 hour (3600s)',
    requiresTtl: true,
  },
  {
    prefix: 'tournament:leader',
    owner: 'BattlesModule (DistributedLeaderElectionService)',
    purpose: 'Distributed orchestrator lease per tournament',
    ttl: 'Lease TTL seconds (with heartbeat renewal)',
    requiresTtl: true,
  },
  {
    prefix: '{codepulse-dlq}',
    owner: 'QueuesModule (DeadLetterQueueService)',
    purpose: 'Cluster-safe hash-tag counter & deduplication set for quarantined DLQ jobs',
    ttl: 'Persistent counter / deduplication marker',
    requiresTtl: false,
  },
] as const;

function assertValidSegment(segment: string | number, label: string): string {
  const normalized = String(segment).trim();
  if (!normalized) {
    throw new Error(`Redis key ${label} must be a non-empty value`);
  }
  if (/[\r\n\0]/.test(normalized)) {
    throw new Error(`Redis key ${label} contains illegal control characters`);
  }
  return normalized;
}

/**
 * Builds a clean colon-delimited Redis key from a prefix and one or more segments.
 */
export function buildRedisKey(
  prefix: string,
  ...parts: Array<string | number>
): string {
  const cleanPrefix = assertValidSegment(prefix, 'prefix').replace(/:+$/, '');
  if (parts.length === 0) {
    return cleanPrefix;
  }
  const cleanParts = parts.map((part, index) =>
    assertValidSegment(part, `part[${index}]`),
  );
  return `${cleanPrefix}:${cleanParts.join(':')}`;
}

/**
 * Domain-specific key builders preserving existing key formats while eliminating
 * ad-hoc string concatenation.
 */
export const RedisKeys = {
  // GitHub Proxy Cache
  githubDeveloper: (username: string) =>
    buildRedisKey('github:developer', username.toLowerCase()),
  githubProfile: (username: string) =>
    buildRedisKey('github:profile', username.toLowerCase()),
  githubRepos: (username: string) =>
    buildRedisKey('github:repos', username.toLowerCase()),
  githubEvents: (username: string) =>
    buildRedisKey('github:events', username.toLowerCase()),
  githubGists: (username: string) =>
    buildRedisKey('github:gists', username.toLowerCase()),
  githubStale: (freshKey: string) => buildRedisKey('github:stale', freshKey),

  // Leaderboards
  leaderboardGlobal: (cursor: string | undefined, limit: number) =>
    buildRedisKey('leaderboard:global', cursor || 'first', limit),
  leaderboardIndia: (cursor: string | undefined, limit: number) =>
    buildRedisKey('leaderboard:india', cursor || 'first', limit),
  leaderboardFriends: (
    username: string,
    cursor: string | undefined,
    limit: number,
  ) => buildRedisKey('leaderboard:friends', username, cursor || 'first', limit),
  githubNetwork: (username: string) => buildRedisKey('github_network', username),
  leaderboardGlobalRatingZset: () => buildRedisKey('leaderboard:global:rating'),
  leaderboardGlobalCommitsZset: () => buildRedisKey('leaderboard:global:commits'),
  leaderboardCountryRatingZset: (country: string) =>
    buildRedisKey(
      'leaderboard:country',
      country.trim().toLowerCase().replace(/\s+/g, '_'),
      'rating',
    ),
  leaderboardCountryCommitsZset: (country: string) =>
    buildRedisKey(
      'leaderboard:country',
      country.trim().toLowerCase().replace(/\s+/g, '_'),
      'commits',
    ),

  // Auth, OAuth & Sessions
  oauthGithubState: (stateHash: string) =>
    buildRedisKey('oauth:gh:state', stateHash),
  oauthPkceCode: (code: string) => buildRedisKey('oauth:code', code),
  oauthFamily: (familyId: string) => buildRedisKey('oauth:family', familyId),
  blacklistToken: (tokenHash: string) => buildRedisKey('blacklist', tokenHash),
  blacklistFamily: (familyId: string) =>
    buildRedisKey('blacklist:family', familyId),
  sessionUser: (userId: string) => buildRedisKey('session:user', userId),
  authToken: (userId: string) => buildRedisKey('auth:token', userId),
  userCache: (userId: string) => buildRedisKey('user', userId, 'cache'),
  userRecentWrite: (userId: string) =>
    buildRedisKey('user:recent_write', userId),

  // Rate Limiting & Idempotency
  rateLimitTokenBucket: (key: string) => buildRedisKey('ratelimit:tb', key),
  rateLimitSlidingWindow: (key: string) => buildRedisKey('ratelimit:sw', key),
  rateLimitIpEndpoint: (ip: string, endpoint: string) =>
    buildRedisKey('ratelimit', ip, endpoint),
  rateLimitUser: (identifier: string) => buildRedisKey('ratelimit', identifier),
  rateLimitAdaptive: (ip: string) => buildRedisKey('ratelimit:adaptive', ip),
  idempotency: (key: string) => buildRedisKey('idempotency', key),

  // Collab, Esports, Battles & Queues
  crdtCheckpoint: (docId: string) => buildRedisKey('crdt:checkpoint', docId),
  broadcastSession: (matchId: string) =>
    buildRedisKey('broadcast:session', matchId),
  raidEncounter: (raidId: string) => buildRedisKey('raid:encounter', raidId),
  tournamentLeader: (tournamentId: string) =>
    buildRedisKey('tournament:leader', tournamentId),
  dlqTotal: () => '{codepulse-dlq}:total',
  dlqCounted: () => '{codepulse-dlq}:counted',
} as const;

export interface RedisTtlViolation {
  file: string;
  line: number;
  snippet: string;
  reason: string;
}

const TTL_EXEMPT_FILES = new Set([
  'backend/src/common/redis/redis.service.ts',
  'backend/src/common/redis/redis-keys.ts',
]);

/**
 * Splits top-level comma-separated call arguments (respecting nested parens/braces/quotes).
 */
function splitCallArgs(argText: string): string[] {
  const args: string[] = [];
  let depthParen = 0;
  let depthBrace = 0;
  let depthBracket = 0;
  let quote: string | null = null;
  let current = '';

  for (let i = 0; i < argText.length; i++) {
    const ch = argText[i];
    const prev = i > 0 ? argText[i - 1] : '';
    if (quote) {
      current += ch;
      if (ch === quote && prev !== '\\') {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') depthParen++;
    else if (ch === ')') depthParen--;
    else if (ch === '{') depthBrace++;
    else if (ch === '}') depthBrace--;
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket--;
    else if (ch === ',' && depthParen === 0 && depthBrace === 0 && depthBracket === 0) {
      args.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim().length > 0) {
    args.push(current.trim());
  }
  return args;
}

/**
 * Static audit helper that flags Redis or CacheManager `.set(...)` calls
 * missing an explicit TTL when writing keys in application modules.
 */
export function auditRedisTtlInSource(
  sourceText: string,
  normalizedPath: string,
): RedisTtlViolation[] {
  if (TTL_EXEMPT_FILES.has(normalizedPath)) {
    return [];
  }

  const violations: RedisTtlViolation[] = [];
  const callRegex = /\b(?:cacheManager|this\.cacheManager\??|redis|this\.redis|client|this\.redisClient)\.(set)\s*\(/g;

  let match: RegExpExecArray | null;
  while ((match = callRegex.exec(sourceText)) !== null) {
    const startIdx = match.index + match[0].length;
    let depth = 1;
    let quote: string | null = null;
    let endIdx = startIdx;

    while (endIdx < sourceText.length && depth > 0) {
      const ch = sourceText[endIdx];
      const prev = endIdx > 0 ? sourceText[endIdx - 1] : '';
      if (quote) {
        if (ch === quote && prev !== '\\') quote = null;
      } else if (ch === "'" || ch === '"' || ch === '`') {
        quote = ch;
      } else if (ch === '(') {
        depth++;
      } else if (ch === ')') {
        depth--;
        if (depth === 0) break;
      }
      endIdx++;
    }

    const rawArgs = sourceText.slice(startIdx, endIdx);
    const args = splitCallArgs(rawArgs);
    const receiverCall = match[0];

    const isCacheManager = receiverCall.includes('cacheManager');
    const hasTtl = isCacheManager
      ? args.length >= 3
      : args.some((a) => /^['"`](EX|PX|EXAT|PXAT)['"`]$/i.test(a)) ||
        (receiverCall.includes('this.redis.set') && args.length >= 3);

    if (!hasTtl) {
      const line = sourceText.slice(0, match.index).split('\n').length;
      violations.push({
        file: normalizedPath,
        line,
        snippet: `${receiverCall}${rawArgs.replace(/\s+/g, ' ').slice(0, 120)})`,
        reason: 'Redis/Cache .set() call is missing an explicit TTL (EX/PX or ttl argument)',
      });
    }
  }

  return violations;
}
