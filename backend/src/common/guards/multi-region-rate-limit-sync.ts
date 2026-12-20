export interface RegionCounterState {
  regionId: string;
  counters: Record<string, number>;
}

export class MultiRegionRateLimitSync {
  private readonly states = new Map<string, Map<string, number>>();

  increment(regionId: string, key: string, amount = 1): number {
    if (amount < 0) throw new Error('amount must be non-negative');
    const bucket = this.getOrCreate(regionId);
    const next = (bucket.get(key) ?? 0) + amount;
    bucket.set(key, next);
    return next;
  }

  mergeFrom(remote: RegionCounterState): void {
    const bucket = this.getOrCreate(remote.regionId);
    for (const [key, val] of Object.entries(remote.counters)) {
      bucket.set(key, Math.max(bucket.get(key) ?? 0, val));
    }
  }

  getGlobalCount(key: string): number {
    let total = 0;
    for (const bucket of this.states.values()) {
      total += bucket.get(key) ?? 0;
    }
    return total;
  }

  exportRegion(regionId: string): RegionCounterState {
    const bucket = this.getOrCreate(regionId);
    return { regionId, counters: Object.fromEntries(bucket.entries()) };
  }

  private getOrCreate(regionId: string): Map<string, number> {
    let bucket = this.states.get(regionId);
    if (!bucket) {
      bucket = new Map();
      this.states.set(regionId, bucket);
    }
    return bucket;
  }
}
