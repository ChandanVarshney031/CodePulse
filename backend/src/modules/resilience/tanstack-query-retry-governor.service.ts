export interface RetryConfig {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export class TanStackQueryRetryGovernorService {
  private config: RetryConfig;

  constructor(config: Partial<RetryConfig> = {}) {
    const rawMaxRetries = config.maxRetries ?? 3;
    const rawBaseDelayMs = config.baseDelayMs ?? 1000;
    const rawMaxDelayMs = config.maxDelayMs ?? 15000;

    this.config = {
      maxRetries: Number.isFinite(rawMaxRetries) ? Math.max(0, Math.floor(rawMaxRetries)) : 3,
      baseDelayMs: Number.isFinite(rawBaseDelayMs) ? Math.max(0, rawBaseDelayMs) : 1000,
      maxDelayMs: Number.isFinite(rawMaxDelayMs) ? Math.max(0, rawMaxDelayMs) : 15000,
    };
  }

  public shouldRetry(
    failureCount: number,
    error?: { status?: number; code?: string } | null,
  ): boolean {
    if (
      typeof failureCount !== 'number' ||
      !Number.isFinite(failureCount) ||
      failureCount < 0 ||
      failureCount >= this.config.maxRetries
    ) {
      return false;
    }

    // Do NOT retry 4xx client errors (400, 401, 403, 404, 422)
    const status = error?.status;
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
      return false;
    }

    return true; // Retry network errors and 5xx
  }

  public calculateRetryDelay(attemptIndex: number): number {
    const safeAttempt =
      typeof attemptIndex === 'number' && Number.isFinite(attemptIndex) && attemptIndex >= 0
        ? Math.floor(attemptIndex)
        : 0;
    const exp = Math.min(
      this.config.maxDelayMs,
      this.config.baseDelayMs * Math.pow(2, safeAttempt),
    );
    const jitter = Math.random() * (exp * 0.25);
    return Math.min(this.config.maxDelayMs, Math.floor(exp + jitter));
  }
}
