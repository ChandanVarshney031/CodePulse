import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import Redis from 'ioredis';
import { RedisKeys } from '../../common/redis/redis-keys';

@Injectable()
export class TokenBlacklistService implements OnModuleInit, OnModuleDestroy {
  private static readonly DEFAULT_TTL_SECONDS = 7 * 24 * 3600;
  private readonly logger = new Logger(TokenBlacklistService.name);
  private redisClient: Redis | null = null;
  private readonly inMemoryBlacklist = new Map<string, number>();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const host = this.configService.get<string>('REDIS_HOST') || 'localhost';
    const port = parseInt(this.configService.get<string>('REDIS_PORT') || '6379', 10);
    const password = this.configService.get<string>('REDIS_PASSWORD') || undefined;

    try {
      this.redisClient = new Redis({
        host,
        port,
        password,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        connectTimeout: 1000,
        enableOfflineQueue: false,
        retryStrategy: () => null, // Do not spam retries if Redis is not running
      });

      this.redisClient.on('error', () => {
        // Suppress unhandled error events and release underlying socket
        this.disconnectRedisClient();
      });

      this.redisClient.connect().catch(() => {
        this.logger.warn('Redis unavailable for token blacklist, using in-memory fallback.');
        this.disconnectRedisClient();
      });
    } catch {
      this.redisClient = null;
    }

    // Periodic sweep for expired in-memory blacklist entries every 60 seconds
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const [key, expiresAt] of this.inMemoryBlacklist.entries()) {
        if (expiresAt <= now) {
          this.inMemoryBlacklist.delete(key);
        }
      }
    }, 60000);
    this.cleanupInterval.unref?.();
  }

  onModuleDestroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.disconnectRedisClient();
  }

  private disconnectRedisClient(): void {
    const client = this.redisClient;
    this.redisClient = null;
    if (client) {
      try {
        client.disconnect();
      } catch {
        // ignore
      }
    }
  }

  private normalizeTtl(ttlSeconds: number): number {
    if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
      return TokenBlacklistService.DEFAULT_TTL_SECONDS;
    }
    return Math.max(1, Math.floor(ttlSeconds));
  }

  private async setBlacklistEntry(key: string, ttlSeconds: number): Promise<void> {
    const effectiveTtl = this.normalizeTtl(ttlSeconds);

    // Always mirror to L1 in-memory blacklist so transient Redis disconnects cannot fail open
    this.inMemoryBlacklist.set(key, Date.now() + effectiveTtl * 1000);

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        await this.redisClient.set(key, '1', 'EX', effectiveTtl);
      } catch {
        // L1 in-memory fallback already updated
      }
    }
  }

  private async isKeyBlacklisted(key: string): Promise<boolean> {
    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        const exists = await this.redisClient.exists(key);
        if (exists === 1) return true;
      } catch {
        // Fall back to in-memory check
      }
    }

    const exp = this.inMemoryBlacklist.get(key);
    if (exp !== undefined) {
      if (exp > Date.now()) return true;
      this.inMemoryBlacklist.delete(key);
    }
    return false;
  }

  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async blacklistToken(
    token: string,
    ttlSeconds: number = TokenBlacklistService.DEFAULT_TTL_SECONDS,
  ): Promise<void> {
    const tokenHash = this.hashToken(token);
    await this.setBlacklistEntry(RedisKeys.blacklistToken(tokenHash), ttlSeconds);
  }

  async blacklistFamily(
    familyId: string,
    ttlSeconds: number = TokenBlacklistService.DEFAULT_TTL_SECONDS,
  ): Promise<void> {
    await this.setBlacklistEntry(RedisKeys.blacklistFamily(familyId), ttlSeconds);
  }

  async isTokenBlacklisted(token: string): Promise<boolean> {
    const tokenHash = this.hashToken(token);
    return this.isKeyBlacklisted(RedisKeys.blacklistToken(tokenHash));
  }

  async isFamilyBlacklisted(familyId: string): Promise<boolean> {
    return this.isKeyBlacklisted(RedisKeys.blacklistFamily(familyId));
  }
}
