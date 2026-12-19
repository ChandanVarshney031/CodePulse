/**
 * AIMD Adaptive Concurrency Limiter [QUEUE-SCHED-02]
 * Increases concurrency additively on healthy RTT responses and backs off
 * multiplicatively when latency exceeds the target SLO threshold.
 */

export class AdaptiveConcurrencyAimdService {
  private readonly minLimit: number;
  private readonly maxLimit: number;
  private readonly targetRttMs: number;
  private limit: number;

  constructor(initialLimit = 10, minLimit = 2, maxLimit = 100, targetRttMs = 80) {
    this.limit = initialLimit;
    this.minLimit = minLimit;
    this.maxLimit = maxLimit;
    this.targetRttMs = targetRttMs;
  }

  public getLimit(): number {
    return this.limit;
  }

  public recordSample(rttMs: number, dropped = false): number {
    if (dropped || rttMs > this.targetRttMs) {
      this.limit = Math.max(this.minLimit, Math.floor(this.limit * 0.7));
    } else {
      this.limit = Math.min(this.maxLimit, this.limit + 1);
    }
    return this.limit;
  }
}
