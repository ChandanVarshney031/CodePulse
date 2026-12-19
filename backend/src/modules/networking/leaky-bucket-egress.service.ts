/**
 * Leaky-Bucket Outbound Egress Pacer [NET-MESH-01]
 * Smooths bursty outbound webhook/RPC traffic into a steady drain rate.
 */

export class LeakyBucketEgressService {
  private readonly capacity: number;
  private readonly drainRatePerSec: number;
  private waterLevel = 0;
  private lastDrainMs: number;

  constructor(capacity = 20, drainRatePerSec = 10, nowMs = Date.now()) {
    this.capacity = capacity;
    this.drainRatePerSec = drainRatePerSec;
    this.lastDrainMs = nowMs;
  }

  private leak(nowMs: number): void {
    const elapsedSec = Math.max(0, (nowMs - this.lastDrainMs) / 1000);
    this.waterLevel = Math.max(0, this.waterLevel - elapsedSec * this.drainRatePerSec);
    this.lastDrainMs = nowMs;
  }

  public admit(units = 1, nowMs = Date.now()): { accepted: boolean; queuedUnits: number } {
    this.leak(nowMs);
    if (this.waterLevel + units > this.capacity) {
      return { accepted: false, queuedUnits: this.waterLevel };
    }
    this.waterLevel += units;
    return { accepted: true, queuedUnits: this.waterLevel };
  }
}
