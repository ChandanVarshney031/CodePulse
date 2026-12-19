import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearGithubNegativeCache,
  getNegativeCacheEntry,
  recordConfirmedNotFound,
  resolveNegativeCacheTtlMs,
  validateGithubUsername,
} from './negative-cache';

describe('validateGithubUsername & negative-cache (#8655)', () => {
  const origTtlMs = process.env.GITHUB_NEGATIVE_CACHE_TTL_MS;
  const origTtlSec = process.env.GITHUB_NOT_FOUND_TTL_SEC;

  beforeEach(() => {
    clearGithubNegativeCache();
    delete process.env.GITHUB_NEGATIVE_CACHE_TTL_MS;
    delete process.env.GITHUB_NOT_FOUND_TTL_SEC;
  });

  afterEach(() => {
    if (origTtlMs !== undefined) process.env.GITHUB_NEGATIVE_CACHE_TTL_MS = origTtlMs;
    else delete process.env.GITHUB_NEGATIVE_CACHE_TTL_MS;
    if (origTtlSec !== undefined) process.env.GITHUB_NOT_FOUND_TTL_SEC = origTtlSec;
    else delete process.env.GITHUB_NOT_FOUND_TTL_SEC;
  });

  it('rejects invalid GitHub username formats with descriptive local messages', () => {
    expect(validateGithubUsername('')).toEqual({
      valid: false,
      status: 400,
      error: 'Username is required.',
    });

    const tooLong = validateGithubUsername('a'.repeat(40));
    expect(tooLong.valid).toBe(false);
    if (!tooLong.valid) {
      expect(tooLong.error).toMatch(/39 characters or fewer/i);
    }

    for (const badHyphens of ['-octocat', 'octocat-', 'octo--cat']) {
      const res = validateGithubUsername(badHyphens);
      expect(res.valid).toBe(false);
      if (!res.valid) {
        expect(res.error).toMatch(/hyphens/i);
      }
    }

    for (const badChars of ['../orgs', 'alice smith', 'alice_bob', 'alice@github', 'alice?x=1']) {
      const res = validateGithubUsername(badChars);
      expect(res.valid).toBe(false);
      if (!res.valid) {
        expect(res.error).toMatch(/alphanumeric/i);
      }
    }

    expect(validateGithubUsername('  Octo-Cat1  ')).toEqual({
      valid: true,
      username: 'Octo-Cat1',
    });
  });

  it('stores confirmed 404 entries for the configurable TTL and expires them afterwards', () => {
    process.env.GITHUB_NOT_FOUND_TTL_SEC = '120';
    expect(resolveNegativeCacheTtlMs()).toBe(120_000);

    const t0 = 5_000_000;
    const stored = recordConfirmedNotFound({
      cacheKey: 'github:ghost-user:server',
      username: 'ghost-user',
      status: 404,
      now: t0,
    });
    expect(stored).not.toBeNull();
    expect(stored?.expiresAt).toBe(t0 + 120_000);

    expect(getNegativeCacheEntry('github:ghost-user:server', t0 + 60_000)?.status).toBe(404);
    expect(getNegativeCacheEntry('github:ghost-user:server', t0 + 120_000)).toBeNull();
  });

  it('never caches rate-limit, auth, or server error statuses as 404', () => {
    for (const status of [401, 403, 429, 500, 502, 503]) {
      const res = recordConfirmedNotFound({
        cacheKey: `github:err-${status}:server`,
        username: `err-${status}`,
        status,
      });
      expect(res).toBeNull();
      expect(getNegativeCacheEntry(`github:err-${status}:server`)).toBeNull();
    }
  });
});
