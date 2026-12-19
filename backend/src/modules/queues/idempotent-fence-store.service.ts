/**
 * Idempotency-Key Deduplication Store [QUEUE-SCHED-10]
 * Prevents duplicate side effects by caching execution outcomes with TTL.
 */

interface IdempotencyRecord<T> {
  state: 'IN_FLIGHT' | 'COMPLETED';
  result?: T;
  expiresAtMs: number;
}

export class IdempotentFenceStoreService<T = unknown> {
  private readonly ttlMs: number;
  private readonly records = new Map<string, IdempotencyRecord<T>>();

  constructor(ttlMs = 60_000) {
    this.ttlMs = ttlMs;
  }

  public begin(key: string, nowMs = Date.now()): { status: 'ACQUIRED' | 'IN_FLIGHT' | 'REPLAY'; result?: T } {
    const existing = this.records.get(key);
    if (existing && existing.expiresAtMs > nowMs) {
      if (existing.state === 'COMPLETED') {
        return { status: 'REPLAY', result: existing.result };
      }
      return { status: 'IN_FLIGHT' };
    }
    this.records.set(key, { state: 'IN_FLIGHT', expiresAtMs: nowMs + this.ttlMs });
    return { status: 'ACQUIRED' };
  }

  public complete(key: string, result: T, nowMs = Date.now()): void {
    this.records.set(key, { state: 'COMPLETED', result, expiresAtMs: nowMs + this.ttlMs });
  }
}
