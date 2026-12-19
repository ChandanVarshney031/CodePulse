/**
 * Exponentially Weighted Moving Average (EWMA) Latency Spike Detector [TELEMETRY-PIPE-02]
 * Tracks rolling mean and variance to flag statistically significant anomalies.
 */

export interface AnomalyCheckResult {
  isAnomaly: boolean;
  ewmaMean: number;
  zScore: number;
}

export class EwmaAnomalyDetectorService {
  private readonly alpha: number;
  private readonly thresholdZ: number;
  private mean: number | null = null;
  private variance = 0;

  constructor(alpha = 0.2, thresholdZ = 3.0) {
    this.alpha = alpha;
    this.thresholdZ = thresholdZ;
  }

  public observe(value: number): AnomalyCheckResult {
    if (this.mean === null) {
      this.mean = value;
      this.variance = 0;
      return { isAnomaly: false, ewmaMean: value, zScore: 0 };
    }

    const diff = value - this.mean;
    const stdDev = Math.sqrt(this.variance);
    const zScore = stdDev > 0 ? Math.abs(diff) / stdDev : 0;
    const isAnomaly = stdDev > 0 && zScore > this.thresholdZ;

    this.mean = this.mean + this.alpha * diff;
    this.variance = (1 - this.alpha) * (this.variance + this.alpha * diff * diff);

    return { isAnomaly, ewmaMean: this.mean, zScore };
  }
}
