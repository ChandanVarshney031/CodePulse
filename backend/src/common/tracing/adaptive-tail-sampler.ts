export interface TraceSpanSummary {
  traceId: string;
  durationMs: number;
  hasError: boolean;
}

export class AdaptiveTailOtelSampler {
  constructor(
    private readonly latencyThresholdMs = 500,
    private readonly baseSampleRate = 0.05,
  ) {}

  shouldSample(span: TraceSpanSummary, randomValue = Math.random()): boolean {
    if (span.hasError || span.durationMs >= this.latencyThresholdMs) {
      return true;
    }
    return randomValue < this.baseSampleRate;
  }
}
