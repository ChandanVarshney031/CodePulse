/**
 * Tail-Based OpenTelemetry Span Sampler [TELEMETRY-PIPE-03]
 * Guarantees 100% retention for error or high-latency traces while sampling
 * healthy fast traces at a configurable baseline rate.
 */

export interface TraceSpanRecord {
  traceId: string;
  durationMs: number;
  hasError: boolean;
}

export class AdaptiveSpanSamplerService {
  private readonly slowThresholdMs: number;
  private readonly baselineRate: number;
  private counter = 0;

  constructor(slowThresholdMs = 250, baselineRate = 0.1) {
    this.slowThresholdMs = slowThresholdMs;
    this.baselineRate = baselineRate;
  }

  public shouldSample(span: TraceSpanRecord): { sample: boolean; reason: string } {
    if (span.hasError) {
      return { sample: true, reason: 'ERROR_TRACE' };
    }
    if (span.durationMs >= this.slowThresholdMs) {
      return { sample: true, reason: 'SLOW_TAIL_TRACE' };
    }
    this.counter += 1;
    const stride = this.baselineRate > 0 ? Math.max(1, Math.round(1 / this.baselineRate)) : Number.MAX_SAFE_INTEGER;
    const sampled = this.counter % stride === 0;
    return { sample: sampled, reason: sampled ? 'BASELINE_SAMPLE' : 'DROPPED' };
  }
}
