/**
 * Full-Jitter Exponential Backoff Calculator [QUEUE-SCHED-04]
 * Computes bounded randomized retry delays and routes exhausted jobs to DLQ.
 */

export class ExponentialJitterBackoffService {
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly maxAttempts: number;

  constructor(baseDelayMs = 100, maxDelayMs = 10_000, maxAttempts = 5) {
    this.baseDelayMs = baseDelayMs;
    this.maxDelayMs = maxDelayMs;
    this.maxAttempts = maxAttempts;
  }

  public computeDelayMs(attempt: number, randomFactor = Math.random()): number {
    const exp = Math.min(this.maxDelayMs, this.baseDelayMs * Math.pow(2, Math.max(0, attempt - 1)));
    return Math.floor(exp * Math.min(1, Math.max(0, randomFactor)));
  }

  public shouldDeadLetter(attempt: number): boolean {
    return attempt >= this.maxAttempts;
  }
}
