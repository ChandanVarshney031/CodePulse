/**
 * Hierarchical Token-Bucket Traffic Shaper [QUEUE-SCHED-01]
 * Enforces burst capacity and steady-state refill rates per tenant key.
 */

interface BucketState {
  tokens: number;
  lastRefillMs: number;
}

export class TokenBucketShaperService {
  private readonly capacity: number;
  private readonly refillPerSec: number;
  private readonly buckets = new Map<string, BucketState>();

  constructor(capacity = 10, refillPerSec = 5) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
  }

  public tryConsume(key: string, cost = 1, nowMs = Date.now()): boolean {
    let state = this.buckets.get(key);
    if (!state) {
      state = { tokens: this.capacity, lastRefillMs: nowMs };
      this.buckets.set(key, state);
    } else {
      const elapsedSec = Math.max(0, (nowMs - state.lastRefillMs) / 1000);
      state.tokens = Math.min(this.capacity, state.tokens + elapsedSec * this.refillPerSec);
      state.lastRefillMs = nowMs;
    }

    if (state.tokens >= cost) {
      state.tokens -= cost;
      return true;
    }
    return false;
  }
}
