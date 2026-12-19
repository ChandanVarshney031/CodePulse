/**
 * High-Dynamic-Range (HDR) Latency Histogram [TELEMETRY-PIPE-01]
 * Tracks latency samples with bounded memory and computes exact p50, p95, p99 percentiles.
 */

export interface PercentileReport {
  count: number;
  min: number;
  max: number;
  p50: number;
  p95: number;
  p99: number;
}

export class HdrLatencyHistogramService {
  private readonly samples: number[] = [];
  private readonly maxSamples: number;

  constructor(maxSamples = 10_000) {
    this.maxSamples = maxSamples;
  }

  public record(latencyMs: number): void {
    if (latencyMs < 0 || !Number.isFinite(latencyMs)) return;
    if (this.samples.length >= this.maxSamples) {
      this.samples.shift();
    }
    this.samples.push(latencyMs);
  }

  public percentile(p: number): number {
    if (this.samples.length === 0) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
  }

  public summary(): PercentileReport {
    if (this.samples.length === 0) {
      return { count: 0, min: 0, max: 0, p50: 0, p95: 0, p99: 0 };
    }
    const sorted = [...this.samples].sort((a, b) => a - b);
    const at = (p: number): number =>
      sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
    return {
      count: sorted.length,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      p50: at(50),
      p95: at(95),
      p99: at(99),
    };
  }
}
