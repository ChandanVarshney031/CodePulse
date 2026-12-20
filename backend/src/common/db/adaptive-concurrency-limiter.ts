export interface AdaptiveLimiterOptions {
  initialLimit?: number;
  minLimit?: number;
  maxLimit?: number;
  targetLatencyMs?: number;
  smoothingFactor?: number;
}

export interface LimiterSnapshot {
  limit: number;
  inFlight: number;
  ewmaLatencyMs: number;
  accepted: number;
  rejected: number;
}

export class ConcurrencyLimitExceededError extends Error {
  constructor(limit: number) {
    super(`Concurrency limit exceeded (limit=${limit})`);
    this.name = 'ConcurrencyLimitExceededError';
  }
}

export class AdaptiveConcurrencyLimiter {
  private limit: number;
  private readonly minLimit: number;
  private readonly maxLimit: number;
  private readonly targetLatencyMs: number;
  private readonly smoothingFactor: number;

  private inFlight = 0;
  private ewmaLatencyMs = 0;
  private accepted = 0;
  private rejected = 0;

  constructor(options: AdaptiveLimiterOptions = {}) {
    this.minLimit = options.minLimit ?? 2;
    this.maxLimit = options.maxLimit ?? 100;
    this.limit = options.initialLimit ?? 10;
    this.targetLatencyMs = options.targetLatencyMs ?? 50;
    this.smoothingFactor = options.smoothingFactor ?? 0.2;

    if (this.minLimit < 1 || this.maxLimit < this.minLimit) {
      throw new Error('Invalid minLimit/maxLimit bounds');
    }
    if (this.limit < this.minLimit || this.limit > this.maxLimit) {
      throw new Error('initialLimit must be within [minLimit, maxLimit]');
    }
  }

  async run<T>(task: () => Promise<T>, nowMs: () => number = Date.now): Promise<T> {
    if (this.inFlight >= this.limit) {
      this.rejected += 1;
      throw new ConcurrencyLimitExceededError(this.limit);
    }

    this.inFlight += 1;
    this.accepted += 1;
    const start = nowMs();

    try {
      const result = await task();
      const latency = Math.max(0, nowMs() - start);
      this.updateLimit(latency, false);
      return result;
    } catch (err) {
      const latency = Math.max(0, nowMs() - start);
      this.updateLimit(latency, true);
      throw err;
    } finally {
      this.inFlight -= 1;
    }
  }

  getSnapshot(): LimiterSnapshot {
    return {
      limit: this.limit,
      inFlight: this.inFlight,
      ewmaLatencyMs: this.ewmaLatencyMs,
      accepted: this.accepted,
      rejected: this.rejected,
    };
  }

  private updateLimit(latencyMs: number, isError: boolean): void {
    this.ewmaLatencyMs =
      this.ewmaLatencyMs === 0
        ? latencyMs
        : this.smoothingFactor * latencyMs +
          (1 - this.smoothingFactor) * this.ewmaLatencyMs;

    if (isError || this.ewmaLatencyMs > this.targetLatencyMs * 1.5) {
      // Multiplicative decrease
      this.limit = Math.max(this.minLimit, Math.floor(this.limit * 0.8));
    } else if (this.ewmaLatencyMs <= this.targetLatencyMs) {
      // Additive increase
      this.limit = Math.min(this.maxLimit, this.limit + 1);
    }
  }
}
