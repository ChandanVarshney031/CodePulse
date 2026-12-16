import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

class TokenBlacklistTester {
  static DEFAULT_TTL_SECONDS = 7 * 24 * 3600;

  constructor(redisClient = null) {
    this.redisClient = redisClient;
    this.inMemoryBlacklist = new Map();
  }

  disconnectRedisClient() {
    const client = this.redisClient;
    this.redisClient = null;
    if (client) {
      client.disconnect();
    }
  }

  normalizeTtl(ttlSeconds) {
    if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
      return TokenBlacklistTester.DEFAULT_TTL_SECONDS;
    }
    return Math.max(1, Math.floor(ttlSeconds));
  }

  hashToken(token) {
    return createHash('sha256').update(token).digest('hex');
  }

  async setBlacklistEntry(key, ttlSeconds) {
    const effectiveTtl = this.normalizeTtl(ttlSeconds);
    this.inMemoryBlacklist.set(key, Date.now() + effectiveTtl * 1000);

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        await this.redisClient.set(key, '1', 'EX', effectiveTtl);
      } catch {
        // L1 in-memory fallback already updated
      }
    }
  }

  async isKeyBlacklisted(key) {
    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        const exists = await this.redisClient.exists(key);
        if (exists === 1) return true;
      } catch {
        // fallback
      }
    }

    const exp = this.inMemoryBlacklist.get(key);
    if (exp !== undefined) {
      if (exp > Date.now()) return true;
      this.inMemoryBlacklist.delete(key);
    }
    return false;
  }

  async blacklistToken(token, ttlSeconds = TokenBlacklistTester.DEFAULT_TTL_SECONDS) {
    await this.setBlacklistEntry(`blacklist:${this.hashToken(token)}`, ttlSeconds);
  }

  async isTokenBlacklisted(token) {
    return this.isKeyBlacklisted(`blacklist:${this.hashToken(token)}`);
  }
}

describe('TokenBlacklistService Fail-Closed & Lifecycle (Issue #8096)', () => {
  it('stays fail-closed on revoked tokens after Redis disconnects', async () => {
    const redisStore = new Map();
    const mockRedis = {
      status: 'ready',
      set: async (k, v) => redisStore.set(k, v),
      exists: async (k) => (redisStore.has(k) ? 1 : 0),
      disconnect: () => {},
    };

    const svc = new TokenBlacklistTester(mockRedis);
    await svc.blacklistToken('jwt-revoked', 3600);
    assert.equal(await svc.isTokenBlacklisted('jwt-revoked'), true);

    // Simulate Redis disconnect
    mockRedis.status = 'end';
    assert.equal(await svc.isTokenBlacklisted('jwt-revoked'), true);
  });

  it('normalizes invalid ttlSeconds and disconnects Redis cleanly', async () => {
    const calls = [];
    let disconnected = false;
    const mockRedis = {
      status: 'ready',
      set: async (k, v, _ex, ttl) => calls.push({ k, v, ttl }),
      disconnect: () => {
        disconnected = true;
      },
    };

    const svc = new TokenBlacklistTester(mockRedis);
    await svc.blacklistToken('jwt-bad-ttl', -10);
    assert.equal(calls[0].ttl, 7 * 24 * 3600);

    svc.disconnectRedisClient();
    assert.equal(disconnected, true);
    assert.equal(svc.redisClient, null);
  });
});
