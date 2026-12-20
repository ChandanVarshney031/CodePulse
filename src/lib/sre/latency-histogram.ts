export interface RouteLatencySummary {
  route: string;
  count: number;
  minMs: number;
  maxMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

/**
 * Low-overhead in-memory rolling latency histogram per API route.
 */
export class RouteLatencyHistogram {
  private readonly maxSamplesPerRoute: number;
  private readonly samples = new Map<string, number[]>();

  constructor(maxSamplesPerRoute = 1024) {
    this.maxSamplesPerRoute = Math.max(10, maxSamplesPerRoute);
  }

  public record(route: string, durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs < 0) return;
    let bucket = this.samples.get(route);
    if (!bucket) {
      bucket = [];
      this.samples.set(route, bucket);
    }
    if (bucket.length >= this.maxSamplesPerRoute) {
      bucket.shift();
    }
    bucket.push(durationMs);
  }

  public getSummary(route: string): RouteLatencySummary | null {
    const bucket = this.samples.get(route);
    if (!bucket || bucket.length === 0) return null;
    const sorted = [...bucket].sort((a, b) => a - b);
    return {
      route,
      count: sorted.length,
      minMs: sorted[0],
      maxMs: sorted[sorted.length - 1],
      p50Ms: percentile(sorted, 50),
      p95Ms: percentile(sorted, 95),
      p99Ms: percentile(sorted, 99),
    };
  }

  public getSnapshot(): Record<string, RouteLatencySummary> {
    const snapshot: Record<string, RouteLatencySummary> = {};
    for (const route of this.samples.keys()) {
      const summary = this.getSummary(route);
      if (summary) snapshot[route] = summary;
    }
    return snapshot;
  }

  public reset(): void {
    this.samples.clear();
  }
}
