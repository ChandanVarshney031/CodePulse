# CodePulse Redis Key & TTL Registry

All Redis and CacheManager keys in `backend/src` are cataloged in [`backend/src/common/redis/redis-keys.ts`](../backend/src/common/redis/redis-keys.ts) and constructed via `buildRedisKey()` / `RedisKeys` helpers rather than ad-hoc string concatenation.

---

## Registered Key Prefixes

| Prefix | Builder (`RedisKeys`) | Owner Module | Purpose | TTL |
| :--- | :--- | :--- | :--- | :--- |
| `github:developer` | `RedisKeys.githubDeveloper(username)` | `GithubModule` (`GithubService`) | Cached GitHub developer analytics summary | `5 minutes (300s)` |
| `github:profile` | `RedisKeys.githubProfile(username)` | `GithubModule` (`GithubService`) | Cached GitHub user profile metadata | `10 minutes (600s)` |
| `github:repos` | `RedisKeys.githubRepos(username)` | `GithubModule` (`GithubService`) | Cached user public repositories list | `5 minutes (300s)` |
| `github:events` | `RedisKeys.githubEvents(username)` | `GithubModule` (`GithubService`) | Cached recent public GitHub events | `3 minutes (180s)` |
| `github:gists` | `RedisKeys.githubGists(username)` | `GithubModule` (`GithubService`) | Cached public GitHub gists summary | `5 minutes (300s)` |
| `github:stale` | `RedisKeys.githubStale(freshKey)` | `GithubModule` (`GithubStaleStore`) | Long-lived stale-while-revalidate fallback payload | `1 hour (3600s)` |
| `github_network` | `RedisKeys.githubNetwork(username)` | `LeaderboardsModule` (`LeaderboardsService`) | Cached followers/following GitHub handles for friends leaderboard | `24 hours (86400s)` |
| `leaderboard:global` | `RedisKeys.leaderboardGlobal(cursor, limit)` / `leaderboardGlobalRatingZset()` / `leaderboardGlobalCommitsZset()` | `LeaderboardsModule` | Paginated global leaderboard slices (`300s–600s`) and CQRS rating/commits ZSET projections | `5–10 minutes (300s–600s)` for slices; persistent for ZSETs |
| `leaderboard:india` | `RedisKeys.leaderboardIndia(cursor, limit)` | `LeaderboardsModule` | Paginated India leaderboard cache slices | `5–10 minutes (300s–600s)` |
| `leaderboard:friends` | `RedisKeys.leaderboardFriends(username, cursor, limit)` | `LeaderboardsModule` | Per-user friends leaderboard slice cache | `24 hours (86400s)` |
| `leaderboard:country` | `RedisKeys.leaderboardCountryRatingZset(country)` / `leaderboardCountryCommitsZset(country)` | `LeaderboardsModule` (`RedisZsetProjectorService`) | CQRS country-scoped rating and commits sorted sets | Persistent projection (rebuilt via CQRS events) |
| `oauth:gh:state` | `RedisKeys.oauthGithubState(stateHash)` | `AuthModule` (`GithubOAuthStateService`) | Single-use GitHub OAuth anti-CSRF state hash | `5 minutes (300s)` (`GITHUB_OAUTH_STATE_TTL_MS`) |
| `oauth:code` | `RedisKeys.oauthPkceCode(code)` | `AuthModule` (`OAuthPkceService`) | Short-lived OAuth PKCE authorization code payload | Configured `ttlSec` (`300s` typical) |
| `oauth:family` | `RedisKeys.oauthFamily(familyId)` | `AuthModule` (`TokenRotationService`) | Refresh token family state for reuse detection | `7 days (604800s)` |
| `blacklist` | `RedisKeys.blacklistToken(tokenHash)` / `blacklistFamily(familyId)` | `AuthModule` (`TokenBlacklistService`) | Revoked JWT token and token-family hashes | Remaining JWT lifetime / `7 days (604800s)` default |
| `session:user` | `RedisKeys.sessionUser(userId)` | `AuthModule` (`GdprShredderService`) | User session cache key purged on GDPR erasure | Session TTL |
| `auth:token` | `RedisKeys.authToken(userId)` | `AuthModule` (`GdprShredderService`) | User auth token cache key purged on GDPR erasure | Token TTL |
| `user:recent_write` | `RedisKeys.userRecentWrite(userId)` | `CommonDb` (`ReplicaRouter`) | Read-your-own-writes primary routing sticky window per user | `5 seconds` (`STICKY_WINDOW_MS`) |
| `ratelimit:tb` | `RedisKeys.rateLimitTokenBucket(key)` | `CommonRedis` (`RedisService`) | Atomic token-bucket rate limiter state | Lua `EX` expiry per bucket |
| `ratelimit:sw` | `RedisKeys.rateLimitSlidingWindow(key)` | `CommonRedis` (`RedisService`) | Atomic sliding-window log rate limiter sorted set | Window seconds via Lua `EXPIRE` |
| `ratelimit:adaptive` | `RedisKeys.rateLimitAdaptive(ip)` | `CommonGuards` (`AdaptiveThrottlerGuard`) | IP-reputation adaptive token bucket state | Bucket refill window via Lua script |
| `ratelimit` | `RedisKeys.rateLimitIpEndpoint(ip, endpoint)` / `rateLimitUser(id)` | `CommonGuards` (`TokenBucketRateLimiterGuard`, `SlidingRateLimitGuard`) | Per-IP/endpoint and per-user sliding window state | `1–15 minutes` |
| `idempotency` | `RedisKeys.idempotency(key)` | `CommonIdempotency` (`IdempotencyService`) | HTTP request idempotency lock and cached response | `120 seconds` default |
| `crdt:checkpoint` | `RedisKeys.crdtCheckpoint(docId)` | `CollabModule` (`CrdtCollabService`) | Compressed CRDT collaborative editor snapshot | `24 hours (86400s)` |
| `broadcast:session` | `RedisKeys.broadcastSession(matchId)` | `EsportsModule` (`BroadcastControllerService`) | Live esports broadcast session metadata | `2 hours (7200s)` |
| `raid:encounter` | `RedisKeys.raidEncounter(raidId)` | `BattlesModule` (`RaidBossService`) | Active raid boss battle encounter state | `1 hour (3600s)` |
| `tournament:leader` | `RedisKeys.tournamentLeader(tournamentId)` | `BattlesModule` (`DistributedLeaderElectionService`) | Distributed orchestrator lease per tournament | Lease TTL seconds (renewed via heartbeat) |
| `{codepulse-dlq}` | `RedisKeys.dlqTotal()` / `dlqCounted()` | `QueuesModule` (`DeadLetterQueueService`) | Cluster-safe hash-tag counter and deduplication set for quarantined DLQ jobs | Persistent counter / deduplication marker |

### Managed Infrastructure Keys
- **BullMQ Queues (`bull:<queue-name>:*`)**: Managed by `@nestjs/bullmq` for `challenges`, `leaderboard-sync`, `github-sync`, `queue-sync-priority`, `queue-sync-bulk`, `queue-battles-eval`, `queue-notifications-push`, and `dead-letter` (`RETRY_POLICY`, `removeOnFail: false`).
- **Redlock / Distributed Locks**: `RedlockService` and `DistributedLockService` always pass `'PX', ttlMs, 'NX'` on lock acquisition.

---

## Using the Helper & Running the TTL Policy Check

Always build keys with `RedisKeys` or `buildRedisKey(prefix, ...parts)` and supply an explicit TTL on `.set()` / `cacheManager.set()`:

```ts
import { RedisKeys, buildRedisKey } from '../../common/redis/redis-keys';

const key = RedisKeys.githubDeveloper(username);
await cacheManager.set(key, payload, 300_000);

const customKey = buildRedisKey('myfeature:item', itemId);
await client.set(customKey, JSON.stringify(value), 'EX', 600);
```

Run the automated key builder and source TTL audit check:

```bash
cd backend
npx jest src/common/redis/redis-keys.spec.ts
```

The test scans all TypeScript source files under `backend/src/` and fails if any `Redis` or `CacheManager` `.set()` call omits an explicit TTL.
