/**
 * Prometheus Metric Label Cardinality Circuit Breaker [TELEMETRY-PIPE-04]
 * Caps distinct label values per metric series to prevent TSDB memory explosion.
 */

export class CardinalityLabelGuardService {
  private readonly maxCardinality: number;
  private readonly seriesValues = new Map<string, Set<string>>();

  constructor(maxCardinality = 100) {
    this.maxCardinality = maxCardinality;
  }

  public sanitizeLabel(metricName: string, labelName: string, rawValue: string): string {
    const key = `${metricName}:${labelName}`;
    let seen = this.seriesValues.get(key);
    if (!seen) {
      seen = new Set<string>();
      this.seriesValues.set(key, seen);
    }
    if (seen.has(rawValue)) {
      return rawValue;
    }
    if (seen.size >= this.maxCardinality) {
      return '__overflow__';
    }
    seen.add(rawValue);
    return rawValue;
  }

  public getCardinality(metricName: string, labelName: string): number {
    return this.seriesValues.get(`${metricName}:${labelName}`)?.size ?? 0;
  }
}
