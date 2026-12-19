/**
 * Caching and Rate Limiting Constants for GitHub API Proxy Routes
 */

import { RedisKeys } from '../../../common/redis/redis-keys';

export const GITHUB_CACHE_KEYS = {
  DEVELOPER: (username: string) => RedisKeys.githubDeveloper(username),
  PROFILE: (username: string) => RedisKeys.githubProfile(username),
  REPOS: (username: string) => RedisKeys.githubRepos(username),
  EVENTS: (username: string) => RedisKeys.githubEvents(username),
  GISTS: (username: string) => RedisKeys.githubGists(username),
  // Long-lived copy served when the fresh key expired or GitHub is failing
  STALE: (freshKey: string) => RedisKeys.githubStale(freshKey),
};

export const GITHUB_CACHE_TTL = {
  // TTLs in milliseconds (cache-manager v5+ uses milliseconds)
  DEVELOPER: 5 * 60 * 1000, // 5 minutes
  PROFILE: 10 * 60 * 1000,  // 10 minutes
  REPOS: 5 * 60 * 1000,     // 5 minutes
  EVENTS: 3 * 60 * 1000,    // 3 minutes
  GISTS: 5 * 60 * 1000,     // 5 minutes
};

export const GITHUB_STALE_TTL = 60 * 60 * 1000; // 1 hour

export const GITHUB_BREAKER_CONFIG = {
  FAILURE_THRESHOLD: 3, // consecutive upstream failures before the breaker opens
  COOLDOWN_MS: 30 * 1000, // time spent OPEN before one trial request is allowed
};

export const GITHUB_RATE_LIMITS = {
  // Global defaults
  DEFAULT_TTL: 60000,  // 60-second window in ms
  DEFAULT_LIMIT: 60,   // 60 requests per minute

  // Proxy route limits (conservative to avoid exhausting GitHub rate limits)
  PROXY_TTL: 60000,    // 60-second window in ms
  PROXY_LIMIT: 30,     // 30 requests per minute per IP / authenticated user

  // Strict operations (sync, cache purge) to avoid abuse
  STRICT_TTL: 60000,   // 60-second window in ms
  STRICT_LIMIT: 10,    // 10 requests per minute per IP / authenticated user
};

