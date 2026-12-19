import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import Redis from 'ioredis';
import { RedisKeys } from './redis-keys';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  retryAfterSeconds: number;
}

export type RateLimitAlgorithm = 'TOKEN_BUCKET' | 'SLIDING_WINDOW';

export interface TokenBucketOptions {
  capacity: number; // Max burst capacity
  refillRatePerSec: number; // Tokens added per second
  cost?: number; // Cost of this request (default 1)
}

export interface SlidingWindowOptions {
  limit: number; // Max requests within window
  windowSec: number; // Window size in seconds
}

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private isConnected = false;
  private readonly luaShaCache = new Map<string, string>();

  // In-memory fallback stores when Redis is unavailable
  private memoryTokenBuckets: Map<
    string,
    { tokens: number; lastRefill: number }
  > = new Map();
  private memorySlidingWindows: Map<string, number[]> = new Map();
  private memoryHLL: Map<string, Set<string>> = new Map();
  private memorySortedSets: Map<string, Map<string, number>> = new Map();
  private memoryStrings: Map<string, { value: string; expiresAt?: number }> = new Map();
  private memoryBuffers: Map<string, { value: Buffer; expiresAt?: number }> = new Map();
  private memoryHashes: Map<string, { data: Map<string, string>; expiresAt?: number }> = new Map();

  // Lua script SHA cache
  private tokenBucketSha: string | null = null;
  private slidingWindowSha: string | null = null;

  /**
   * Atomic Lua script for Token Bucket algorithm with sub-millisecond execution.
   * KEYS[1]: bucket key (e.g. ratelimit:tb:{key})
   * ARGV[1]: capacity (max burst size)
   * ARGV[2]: refillRatePerSec (tokens added per second)
   * ARGV[3]: now (current timestamp in seconds, floating point)
   * ARGV[4]: cost (tokens requested, default 1)
   *
   * Returns: [allowed (1 or 0), remainingTokens, resetSeconds, retryAfterSeconds]
   */
  public static readonly TOKEN_BUCKET_LUA = `
    local key = KEYS[1]
    local capacity = tonumber(ARGV[1])
    local refill_rate = tonumber(ARGV[2])
    local now = tonumber(ARGV[3])
    local cost = tonumber(ARGV[4]) or 1

    local data = redis.call("HMGET", key, "tokens", "last_refill")
    local tokens = tonumber(data[1])
    local last_refill = tonumber(data[2])

    if tokens == nil or last_refill == nil then
      tokens = capacity
      last_refill = now
    else
      local delta = math.max(0, now - last_refill)
      local added = delta * refill_rate
      tokens = math.min(capacity, tokens + added)
      last_refill = now
    end

    local allowed = 0
    local retry_after = 0

    if tokens >= cost then
      allowed = 1
      tokens = tokens - cost
    else
      local needed = cost - tokens
      retry_after = math.ceil(needed / refill_rate)
    end

    local ttl = math.ceil(capacity / refill_rate) * 2
    if ttl < 60 then ttl = 60 end

    redis.call("HMSET", key, "tokens", tokens, "last_refill", last_refill)
    redis.call("EXPIRE", key, ttl)

    local reset_seconds = math.ceil((capacity - tokens) / refill_rate)
    return { allowed, math.floor(tokens), reset_seconds, retry_after }
  `;

  /**
   * Atomic Lua script for Sliding Window Log algorithm.
   * KEYS[1]: window key (e.g. ratelimit:sw:{key})
   * ARGV[1]: limit (max requests allowed in window)
   * ARGV[2]: windowSec (window length in seconds)
   * ARGV[3]: nowMs (current timestamp in milliseconds)
   * ARGV[4]: memberId (unique identifier for this request)
   *
   * Returns: [allowed (1 or 0), remainingRequests, resetSeconds, retryAfterSeconds]
   */
  public static readonly SLIDING_WINDOW_LUA = `
    local key = KEYS[1]
    local limit = tonumber(ARGV[1])
    local window_sec = tonumber(ARGV[2])
    local now_ms = tonumber(ARGV[3])
    local member_id = ARGV[4]

    local window_ms = window_sec * 1000
    local clear_before = now_ms - window_ms

    -- Remove expired timestamps outside the sliding window
    redis.call("ZREMRANGEBYSCORE", key, "-inf", clear_before)

    local current_count = redis.call("ZCARD", key)
    local allowed = 0
    local retry_after = 0

    if current_count < limit then
      allowed = 1
      redis.call("ZADD", key, now_ms, member_id)
      current_count = current_count + 1
    else
      -- Find earliest timestamp in window to determine retry-after
      local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
      if oldest and #oldest >= 2 then
        local oldest_time = tonumber(oldest[2])
        local expire_time = oldest_time + window_ms
        retry_after = math.ceil(math.max(0, expire_time - now_ms) / 1000)
      else
        retry_after = window_sec
      end
    end

    redis.call("EXPIRE", key, window_sec * 2)

    local remaining = math.max(0, limit - current_count)
    return { allowed, remaining, window_sec, retry_after }
  `;

  /**
   * Atomic Lua script for Distributed Lock release.
   * KEYS[1]: lock key
   * ARGV[1]: owner fencing token
   */
  public static readonly RELEASE_LOCK_LUA = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;

  private async evalLuaSha(
    script: string,
    numKeys: number,
    ...args: Array<string | number>
  ): Promise<unknown> {
    if (!this.client) {
      throw new Error('Redis client is not initialized');
    }

    let sha = this.luaShaCache.get(script);
    if (!sha) {
      sha = createHash('sha1').update(script).digest('hex');
      this.luaShaCache.set(script, sha);
    }

    try {
      return await this.client.evalsha(sha, numKeys, ...args);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('NOSCRIPT')) {
        const loadedSha = await this.client.script('LOAD', script);
        if (typeof loadedSha === 'string' && loadedSha.length > 0) {
          sha = loadedSha;
          this.luaShaCache.set(script, loadedSha);
        }
        return await this.client.evalsha(sha, numKeys, ...args);
      }
      throw err;
    }
  }

  constructor(@Optional() private readonly configService?: ConfigService) {}

  async onModuleInit(): Promise<void> {
    if (process.env.CI_SMOKE_BOOT === 'true') {
      return;
    }
    await this.initClient();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch (err) {
        this.logger.warn(`Error disconnecting Redis: ${err}`);
      }
      this.client = null;
      this.isConnected = false;
    }
  }

  private async initClient(): Promise<void> {
    try {
      const host =
        this.configService?.get<string>('REDIS_HOST') ||
        process.env.REDIS_HOST ||
        'localhost';
      const port = parseInt(
        this.configService?.get<string>('REDIS_PORT') ||
          process.env.REDIS_PORT ||
          '6379',
        10,
      );
      const password =
        this.configService?.get<string>('REDIS_PASSWORD') ||
        process.env.REDIS_PASSWORD ||
        undefined;
      const username =
        this.configService?.get<string>('REDIS_USERNAME') ||
        process.env.REDIS_USERNAME ||
        undefined;

      this.client = new Redis({
        host,
        port,
        password,
        username,
        tls:
          this.configService?.get<string>('REDIS_TLS') === 'true' ||
          process.env.REDIS_TLS === 'true'
            ? {}
            : ['false', '0'].includes(
                this.configService?.get<string>('REDIS_TLS') ||
                  process.env.REDIS_TLS ||
                  '',
              ) || ['redis', 'localhost', '127.0.0.1'].includes(host)
            ? undefined
            : password
            ? {}
            : undefined,
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: () => null,
      });

      this.client.on('connect', () => {
        this.isConnected = true;
        this.logger.log(`RedisService connected to ${host}:${port}`);
      });

      this.client.on('error', (err) => {
        this.isConnected = false;
        this.logger.warn(`Redis connection error: ${err.message}`);
      });

      await this.client.connect().catch((err) => {
        this.logger.warn(`Redis connect failed: ${err.message}`);
      });
    } catch (err: any) {
      this.logger.warn(`Could not initialize Redis client: ${err.message}`);
    }
  }

  public getClient(): Redis | null {
    return this.client;
  }

  /**
   * Executes atomic Token Bucket algorithm in Redis or memory fallback.
   */
  async checkTokenBucket(
    key: string,
    options: TokenBucketOptions,
  ): Promise<RateLimitResult> {
    const { capacity, refillRatePerSec, cost = 1 } = options;
    const nowSec = Date.now() / 1000;
    const redisKey = RedisKeys.rateLimitTokenBucket(key);

    if (this.client && this.isConnected) {
      try {
        const rawRes = await this.evalLuaSha(
          RedisService.TOKEN_BUCKET_LUA,
          1,
          redisKey,
          capacity.toString(),
          refillRatePerSec.toString(),
          nowSec.toString(),
          cost.toString(),
        );

        if (Array.isArray(rawRes)) {
          const allowed = rawRes[0] === 1;
          const remaining = Number(rawRes[1]);
          const resetSeconds = Number(rawRes[2]);
          const retryAfterSeconds = Number(rawRes[3]);

          return {
            allowed,
            limit: capacity,
            remaining,
            resetSeconds,
            retryAfterSeconds,
          };
        }
      } catch (err: any) {
        this.logger.debug(
          `Redis token bucket eval failed, falling back to in-memory: ${err.message}`,
        );
      }
    }

    // In-memory fallback
    return this.checkTokenBucketMemory(key, options);
  }

  /**
   * Executes atomic Sliding Window Log algorithm in Redis or memory fallback.
   */
  async checkSlidingWindow(
    key: string,
    options: SlidingWindowOptions,
  ): Promise<RateLimitResult> {
    const { limit, windowSec } = options;
    const nowMs = Date.now();
    const redisKey = RedisKeys.rateLimitSlidingWindow(key);
    const memberId = `${nowMs}-${Math.random().toString(36).substring(2, 7)}`;

    if (this.client && this.isConnected) {
      try {
        const rawRes = await this.evalLuaSha(
          RedisService.SLIDING_WINDOW_LUA,
          1,
          redisKey,
          limit.toString(),
          windowSec.toString(),
          nowMs.toString(),
          memberId,
        );

        if (Array.isArray(rawRes)) {
          const allowed = rawRes[0] === 1;
          const remaining = Number(rawRes[1]);
          const resetSeconds = Number(rawRes[2]);
          const retryAfterSeconds = Number(rawRes[3]);

          return {
            allowed,
            limit,
            remaining,
            resetSeconds,
            retryAfterSeconds,
          };
        }
      } catch (err: any) {
        this.logger.debug(
          `Redis sliding window eval failed, falling back to in-memory: ${err.message}`,
        );
      }
    }

    // In-memory fallback
    return this.checkSlidingWindowMemory(key, options);
  }

  /**
   * In-memory implementation of Token Bucket algorithm.
   */
  public checkTokenBucketMemory(
    key: string,
    options: TokenBucketOptions,
  ): RateLimitResult {
    const { capacity, refillRatePerSec, cost = 1 } = options;
    const nowSec = Date.now() / 1000;

    let bucket = this.memoryTokenBuckets.get(key);
    if (!bucket) {
      bucket = { tokens: capacity, lastRefill: nowSec };
      this.memoryTokenBuckets.set(key, bucket);
    } else {
      const delta = Math.max(0, nowSec - bucket.lastRefill);
      bucket.tokens = Math.min(capacity, bucket.tokens + delta * refillRatePerSec);
      bucket.lastRefill = nowSec;
    }

    const allowed = bucket.tokens >= cost;
    let retryAfterSeconds = 0;

    if (allowed) {
      bucket.tokens -= cost;
    } else {
      const needed = cost - bucket.tokens;
      retryAfterSeconds = Math.ceil(needed / refillRatePerSec);
    }

    const remaining = Math.floor(bucket.tokens);
    const resetSeconds = Math.ceil((capacity - bucket.tokens) / refillRatePerSec);

    return {
      allowed,
      limit: capacity,
      remaining,
      resetSeconds,
      retryAfterSeconds,
    };
  }

  /**
   * In-memory implementation of Sliding Window Log algorithm.
   */
  public checkSlidingWindowMemory(
    key: string,
    options: SlidingWindowOptions,
  ): RateLimitResult {
    const { limit, windowSec } = options;
    const nowMs = Date.now();
    const windowMs = windowSec * 1000;
    const cutoff = nowMs - windowMs;

    let window = this.memorySlidingWindows.get(key) || [];
    window = window.filter((ts) => ts > cutoff);

    const allowed = window.length < limit;
    let retryAfterSeconds = 0;

    if (allowed) {
      window.push(nowMs);
    } else {
      const oldest = window[0] || nowMs;
      const expireTime = oldest + windowMs;
      retryAfterSeconds = Math.ceil(Math.max(0, expireTime - nowMs) / 1000);
    }

    this.memorySlidingWindows.set(key, window);
    const remaining = Math.max(0, limit - window.length);

    return {
      allowed,
      limit,
      remaining,
      resetSeconds: windowSec,
      retryAfterSeconds,
    };
  }

  /**
   * HyperLogLog: Adds elements to a HyperLogLog structure for approximate cardinality tracking.
   */
  async pfAdd(key: string, ...elements: string[]): Promise<number> {
    if (elements.length === 0) return 0;
    if (this.client && this.isConnected) {
      try {
        return await (this.client as any).pfadd(key, ...elements);
      } catch (err: any) {
        this.logger.debug(`pfAdd failed, fallback to in-memory: ${err.message}`);
      }
    }

    let set = this.memoryHLL.get(key);
    if (!set) {
      set = new Set<string>();
      this.memoryHLL.set(key, set);
    }
    let added = 0;
    for (const el of elements) {
      if (!set.has(el)) {
        set.add(el);
        added = 1;
      }
    }
    return added;
  }

  /**
   * HyperLogLog: Retrieves approximate cardinality of unique elements across one or multiple keys.
   */
  async pfCount(...keys: string[]): Promise<number> {
    if (keys.length === 0) return 0;
    if (this.client && this.isConnected) {
      try {
        return await (this.client as any).pfcount(...keys);
      } catch (err: any) {
        this.logger.debug(`pfCount failed, fallback to in-memory: ${err.message}`);
      }
    }

    const union = new Set<string>();
    for (const k of keys) {
      const set = this.memoryHLL.get(k);
      if (set) {
        for (const item of set) union.add(item);
      }
    }
    return union.size;
  }

  /**
   * Sorted Set: Adds a member with score (timestamp or counter).
   */
  async zAdd(key: string, score: number, member: string): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.zadd(key, score, member);
      } catch (err: any) {
        this.logger.debug(`zAdd failed, fallback to in-memory: ${err.message}`);
      }
    }

    let zset = this.memorySortedSets.get(key);
    if (!zset) {
      zset = new Map<string, number>();
      this.memorySortedSets.set(key, zset);
    }
    const isNew = !zset.has(member);
    zset.set(member, score);
    return isNew ? 1 : 0;
  }

  /**
   * Sorted Set: Removes members within score range.
   */
  async zRemRangeByScore(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.zremrangebyscore(key, min, max);
      } catch (err: any) {
        this.logger.debug(`zRemRangeByScore failed, fallback to in-memory: ${err.message}`);
      }
    }

    const zset = this.memorySortedSets.get(key);
    if (!zset) return 0;
    const minNum = min === '-inf' ? -Infinity : Number(min);
    const maxNum = max === '+inf' ? Infinity : Number(max);
    let removed = 0;
    for (const [member, score] of zset.entries()) {
      if (score >= minNum && score <= maxNum) {
        zset.delete(member);
        removed++;
      }
    }
    return removed;
  }

  /**
   * Sorted Set: Returns total cardinality.
   */
  async zCard(key: string): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.zcard(key);
      } catch (err: any) {
        this.logger.debug(`zCard failed, fallback to in-memory: ${err.message}`);
      }
    }
    return this.memorySortedSets.get(key)?.size || 0;
  }

  /**
   * Sorted Set: Counts members within score range.
   */
  async zCount(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.zcount(key, min, max);
      } catch (err: any) {
        this.logger.debug(`zCount failed, fallback to in-memory: ${err.message}`);
      }
    }

    const zset = this.memorySortedSets.get(key);
    if (!zset) return 0;
    const minNum = min === '-inf' ? -Infinity : Number(min);
    const maxNum = max === '+inf' ? Infinity : Number(max);
    let count = 0;
    for (const score of zset.values()) {
      if (score >= minNum && score <= maxNum) count++;
    }
    return count;
  }

  /**
   * Sorted Set: Returns members within score range.
   */
  async zRangeByScore(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<string[]> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.zrangebyscore(key, min, max);
      } catch (err: any) {
        this.logger.debug(`zRangeByScore failed, fallback to in-memory: ${err.message}`);
      }
    }

    const zset = this.memorySortedSets.get(key);
    if (!zset) return [];
    const minNum = min === '-inf' ? -Infinity : Number(min);
    const maxNum = max === '+inf' ? Infinity : Number(max);
    const matches: Array<{ member: string; score: number }> = [];
    for (const [member, score] of zset.entries()) {
      if (score >= minNum && score <= maxNum) {
        matches.push({ member, score });
      }
    }
    matches.sort((a, b) => a.score - b.score);
    return matches.map((m) => m.member);
  }

  /**
   * Atomic batch ingestion of hype reactions using HyperLogLog and Sorted Sets.
   * Enables batching 10,000+ reactions/sec with sub-millisecond execution.
   */
  async batchAddHypeReactions(
    battleId: string,
    reactions: Array<{ emoji: string; userId: string; timestamp: number }>,
  ): Promise<void> {
    if (!reactions || reactions.length === 0) return;

    const hllKey = `hype:hll:${battleId}`;
    const zsetKey = `hype:zset:${battleId}`;
    const userIds = reactions.map((r) => r.userId || 'anonymous');

    if (this.client && this.isConnected) {
      try {
        const pipeline = this.client.pipeline();
        pipeline.pfadd(hllKey, ...userIds);
        pipeline.expire(hllKey, 7200);

        for (const r of reactions) {
          const uniqueMember = `${r.emoji}:${r.userId || 'anon'}:${r.timestamp}:${Math.random().toString(36).slice(2, 6)}`;
          pipeline.zadd(zsetKey, r.timestamp, uniqueMember);
        }
        pipeline.expire(zsetKey, 7200);
        await pipeline.exec();
        return;
      } catch (err: any) {
        this.logger.debug(`batchAddHypeReactions pipeline failed, falling back: ${err.message}`);
      }
    }

    // In-memory fallback
    await this.pfAdd(hllKey, ...userIds);
    for (const r of reactions) {
      const uniqueMember = `${r.emoji}:${r.userId || 'anon'}:${r.timestamp}:${Math.random().toString(36).slice(2, 6)}`;
      await this.zAdd(zsetKey, r.timestamp, uniqueMember);
    }
  }

  /**
   * Retrieves aggregated hype statistics across a sliding time window (default 1000ms).
   */
  async getHypeStats(
    battleId: string,
    windowMs = 1000,
  ): Promise<{
    uniqueSpectators: number;
    windowReactions: number;
    densityVectors: Record<string, number>;
  }> {
    const hllKey = `hype:hll:${battleId}`;
    const zsetKey = `hype:zset:${battleId}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    const [uniqueSpectators, members] = await Promise.all([
      this.pfCount(hllKey),
      this.zRangeByScore(zsetKey, cutoff, now),
    ]);

    const densityVectors: Record<string, number> = {
      '🔥': 0,
      '🚀': 0,
      '💡': 0,
      '🤯': 0,
      '💀': 0,
    };

    for (const m of members) {
      const emoji = m.split(':')[0];
      if (emoji) {
        densityVectors[emoji] = (densityVectors[emoji] || 0) + 1;
      }
    }

    return {
      uniqueSpectators,
      windowReactions: members.length,
      densityVectors,
    };
  }

  /**
   * String KV: Retrieves value by key.
   */
  async get(key: string): Promise<string | null> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.get(key);
      } catch (err: any) {
        this.logger.debug(`get failed, fallback to in-memory: ${err.message}`);
      }
    }
    const item = this.memoryStrings.get(key);
    if (!item) return null;
    if (item.expiresAt && Date.now() > item.expiresAt) {
      this.memoryStrings.delete(key);
      return null;
    }
    return item.value;
  }

  /**
   * String KV: Sets key to value with optional TTL in seconds.
   */
  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.client && this.isConnected) {
      try {
        if (ttlSeconds && ttlSeconds > 0) {
          await this.client.set(key, value, 'EX', ttlSeconds);
        } else {
          await this.client.set(key, value);
        }
        return;
      } catch (err: any) {
        this.logger.debug(`set failed, fallback to in-memory: ${err.message}`);
      }
    }
    const expiresAt =
      ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : undefined;
    this.memoryStrings.set(key, { value, expiresAt });
  }

  /**
   * String KV: Deletes key from store.
   */
  async del(key: string): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.del(key);
      } catch (err: any) {
        this.logger.debug(`del failed, fallback to in-memory: ${err.message}`);
      }
    }
    const existed = this.memoryStrings.delete(key);
    return existed ? 1 : 0;
  }

  /**
   * Deletes keys matching a pattern from Redis or in-memory fallback stores.
   */
  async delPattern(pattern: string): Promise<number> {
    let deletedCount = 0;
    if (this.client && this.isConnected) {
      try {
        const keys = await this.client.keys(pattern);
        if (keys && keys.length > 0) {
          deletedCount = await this.client.del(...keys);
        }
      } catch (err: any) {
        this.logger.debug(`delPattern failed, fallback to in-memory: ${err.message}`);
      }
    }

    const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    for (const k of Array.from(this.memoryStrings.keys())) {
      if (regex.test(k)) {
        this.memoryStrings.delete(k);
        deletedCount++;
      }
    }
    for (const k of Array.from(this.memoryTokenBuckets.keys())) {
      if (regex.test(k)) {
        this.memoryTokenBuckets.delete(k);
        deletedCount++;
      }
    }
    for (const k of Array.from(this.memorySlidingWindows.keys())) {
      if (regex.test(k)) {
        this.memorySlidingWindows.delete(k);
        deletedCount++;
      }
    }
    for (const k of Array.from(this.memorySortedSets.keys())) {
      if (regex.test(k)) {
        this.memorySortedSets.delete(k);
        deletedCount++;
      }
    }
    for (const k of Array.from(this.memoryHLL.keys())) {
      if (regex.test(k)) {
        this.memoryHLL.delete(k);
        deletedCount++;
      }
    }
    return deletedCount;
  }

  /**
   * String KV: Increments key with optional TTL on creation.
   */
  async incr(key: string, ttlSeconds?: number): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        const val = await this.client.incr(key);
        if (ttlSeconds && ttlSeconds > 0) {
          const ttl = await this.client.ttl(key);
          if (ttl === -1) {
            await this.client.expire(key, ttlSeconds);
          }
        }
        return val;
      } catch (err: any) {
        this.logger.debug(`incr failed, fallback to in-memory: ${err.message}`);
      }
    }
    const item = this.memoryStrings.get(key);
    let current = 0;
    if (item) {
      if (item.expiresAt && Date.now() > item.expiresAt) {
        this.memoryStrings.delete(key);
        current = 0;
      } else {
        current = parseInt(item.value, 10) || 0;
      }
    }
    const nextVal = current + 1;
    const expiresAt =
      item?.expiresAt ||
      (ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : undefined);
    this.memoryStrings.set(key, { value: nextVal.toString(), expiresAt });
    return nextVal;
  }

  /**
   * String KV: Returns TTL in seconds for key.
   * Returns -2 if key does not exist, -1 if key exists without TTL.
   */
  async ttl(key: string): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.ttl(key);
      } catch (err: any) {
        this.logger.debug(`ttl failed, fallback to in-memory: ${err.message}`);
      }
    }
    const item = this.memoryStrings.get(key) || this.memoryHashes.get(key);
    if (!item) return -2;
    if (!item.expiresAt) return -1;
    const remainingMs = item.expiresAt - Date.now();
    if (remainingMs <= 0) {
      this.memoryStrings.delete(key);
      this.memoryHashes.delete(key);
      return -2;
    }
    return Math.ceil(remainingMs / 1000);
  }

  /**
   * Hash: Sets field in hash with optional TTL in seconds for the key.
   */
  async hset(key: string, field: string, value: string): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.hset(key, field, value);
      } catch (err: any) {
        this.logger.debug(`hset failed, fallback to in-memory: ${err.message}`);
      }
    }
    let entry = this.memoryHashes.get(key);
    if (!entry || (entry.expiresAt && Date.now() > entry.expiresAt)) {
      entry = { data: new Map() };
      this.memoryHashes.set(key, entry);
    }
    const isNew = entry.data.has(field) ? 0 : 1;
    entry.data.set(field, value);
    return isNew;
  }

  /**
   * Hash: Sets multiple fields in hash.
   */
  async hmset(key: string, fields: Record<string, string>): Promise<'OK' | number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.hmset(key, fields);
      } catch (err: any) {
        this.logger.debug(`hmset failed, fallback to in-memory: ${err.message}`);
      }
    }
    let entry = this.memoryHashes.get(key);
    if (!entry || (entry.expiresAt && Date.now() > entry.expiresAt)) {
      entry = { data: new Map() };
      this.memoryHashes.set(key, entry);
    }
    for (const [f, v] of Object.entries(fields)) {
      entry.data.set(f, v);
    }
    return 'OK';
  }

  /**
   * Hash: Gets field in hash.
   */
  async hget(key: string, field: string): Promise<string | null> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.hget(key, field);
      } catch (err: any) {
        this.logger.debug(`hget failed, fallback to in-memory: ${err.message}`);
      }
    }
    const entry = this.memoryHashes.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.memoryHashes.delete(key);
      return null;
    }
    return entry.data.get(field) ?? null;
  }

  /**
   * Hash: Gets all fields in hash.
   */
  async hgetall(key: string): Promise<Record<string, string>> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.hgetall(key);
      } catch (err: any) {
        this.logger.debug(`hgetall failed, fallback to in-memory: ${err.message}`);
      }
    }
    const entry = this.memoryHashes.get(key);
    if (!entry) return {};
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.memoryHashes.delete(key);
      return {};
    }
    const result: Record<string, string> = {};
    for (const [k, v] of entry.data.entries()) {
      result[k] = v;
    }
    return result;
  }

  /**
   * Hash: Deletes one or more fields from hash.
   */
  async hdel(key: string, ...fields: string[]): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.hdel(key, ...fields);
      } catch (err: any) {
        this.logger.debug(`hdel failed, fallback to in-memory: ${err.message}`);
      }
    }
    const entry = this.memoryHashes.get(key);
    if (!entry) return 0;
    let deleted = 0;
    for (const f of fields) {
      if (entry.data.delete(f)) deleted++;
    }
    return deleted;
  }

  /**
   * Key: Sets key TTL in seconds.
   */
  async expire(key: string, ttlSeconds: number): Promise<number> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.expire(key, ttlSeconds);
      } catch (err: any) {
        this.logger.debug(`expire failed, fallback to in-memory: ${err.message}`);
      }
    }
    const expiresAt = Date.now() + ttlSeconds * 1000;
    const strItem = this.memoryStrings.get(key);
    if (strItem) strItem.expiresAt = expiresAt;
    const hashItem = this.memoryHashes.get(key);
    if (hashItem) hashItem.expiresAt = expiresAt;
    return 1;
  }

  /**
   * Reset helper for tests
   */
  public clearMemoryStores(): void {
    this.memoryTokenBuckets.clear();
    this.memorySlidingWindows.clear();
    this.memoryHLL.clear();
    this.memorySortedSets.clear();
    this.memoryStrings.clear();
    this.memoryBuffers.clear();
    this.memoryHashes.clear();
  }

  /**
   * Stores raw binary buffers (e.g., MessagePack payloads) using Redis Buffer I/O.
   */
  async setBuffer(key: string, value: Buffer, ttlSeconds?: number): Promise<'OK'> {
    if (this.client && this.isConnected) {
      try {
        if (ttlSeconds && ttlSeconds > 0) {
          await this.client.set(key, value, 'EX', ttlSeconds);
        } else {
          await this.client.set(key, value);
        }
        return 'OK';
      } catch (err: any) {
        this.logger.debug(`setBuffer failed, fallback to in-memory: ${err.message}`);
      }
    }

    const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : undefined;
    this.memoryBuffers.set(key, { value: Buffer.from(value), expiresAt });
    return 'OK';
  }

  /**
   * Reads raw binary buffers via ioredis `getBuffer()` (returnBuffers semantics).
   */
  async getBuffer(key: string): Promise<Buffer | null> {
    if (this.client && this.isConnected) {
      try {
        return await this.client.getBuffer(key);
      } catch (err: any) {
        this.logger.debug(`getBuffer failed, fallback to in-memory: ${err.message}`);
      }
    }

    const entry = this.memoryBuffers.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() >= entry.expiresAt) {
      this.memoryBuffers.delete(key);
      return null;
    }
    return Buffer.from(entry.value);
  }

  /**
   * Acquires an atomic Redis distributed lock with TTL fencing token to prevent
   * distributed lock starvation during high-concurrency match & tournament updates.
   */
  async acquireDistributedLock(
    lockKey: string,
    ownerToken: string,
    ttlMs = 3000,
  ): Promise<boolean> {
    const fullKey = `lock:${lockKey}`;
    if (this.client && this.isConnected) {
      try {
        const res = await (this.client as any).set(fullKey, ownerToken, 'PX', ttlMs, 'NX');
        return res === 'OK';
      } catch (err: any) {
        this.logger.debug(`Redis lock acquire failed, using in-memory lock: ${err.message}`);
      }
    }

    const existing = this.memoryStrings.get(fullKey);
    if (existing && (!existing.expiresAt || Date.now() < existing.expiresAt)) {
      return false;
    }
    this.memoryStrings.set(fullKey, {
      value: ownerToken,
      expiresAt: Date.now() + ttlMs,
    });
    return true;
  }

  /**
   * Releases a distributed lock only if the caller owns the active fencing token.
   */
  async releaseDistributedLock(lockKey: string, ownerToken: string): Promise<boolean> {
    const fullKey = `lock:${lockKey}`;
    if (this.client && this.isConnected) {
      try {
        const deleted = await this.evalLuaSha(
          RedisService.RELEASE_LOCK_LUA,
          1,
          fullKey,
          ownerToken,
        );
        return Number(deleted) === 1;
      } catch (err: any) {
        this.logger.debug(`Redis lock release failed, using in-memory lock: ${err.message}`);
      }
    }

    const existing = this.memoryStrings.get(fullKey);
    if (existing && existing.value === ownerToken) {
      this.memoryStrings.delete(fullKey);
      return true;
    }
    return false;
  }
}
