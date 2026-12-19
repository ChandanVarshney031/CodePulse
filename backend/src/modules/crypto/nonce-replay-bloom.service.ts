/**
 * Sliding-Window Cryptographic Nonce Replay Guard [CRYPTO-GUARD-08]
 * Prevents replay attacks by tracking seen nonces with deterministic TTL eviction.
 */

export class NonceReplayBloomService {
  private readonly ttlMs: number;
  private readonly seen = new Map<string, number>();

  constructor(ttlMs = 300_000) {
    this.ttlMs = ttlMs;
  }

  public acceptNonce(nonce: string, nowMs = Date.now()): boolean {
    this.pruneExpired(nowMs);
    if (nonce.trim().length === 0 || this.seen.has(nonce)) {
      return false;
    }
    this.seen.set(nonce, nowMs + this.ttlMs);
    return true;
  }

  public pruneExpired(nowMs = Date.now()): number {
    let removed = 0;
    for (const [nonce, expiresAt] of this.seen.entries()) {
      if (expiresAt <= nowMs) {
        this.seen.delete(nonce);
        removed += 1;
      }
    }
    return removed;
  }

  public activeCount(): number {
    return this.seen.size;
  }
}
