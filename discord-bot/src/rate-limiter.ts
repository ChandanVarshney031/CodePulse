export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window per-Discord-user rate limiter to prevent slash-command spam
 * and protect upstream CodePulse public endpoints.
 */
export class PerUserRateLimiter {
  private readonly windows = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number = 5,
    private readonly windowMs: number = 60_000,
  ) {}

  consume(userId: string, nowMs: number = Date.now()): RateLimitResult {
    const cutoff = nowMs - this.windowMs;
    const history = (this.windows.get(userId) ?? []).filter((ts) => ts > cutoff);

    if (history.length >= this.maxRequests) {
      this.windows.set(userId, history);
      const oldestActive = history[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldestActive + this.windowMs - nowMs);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    history.push(nowMs);
    this.windows.set(userId, history);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - history.length),
      retryAfterSeconds: 0,
    };
  }
}
