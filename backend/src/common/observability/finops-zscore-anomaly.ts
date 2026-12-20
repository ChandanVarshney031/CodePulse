export interface CostDataPoint {
  timestamp: string;
  costUsd: number;
}

export interface ZScoreAnomalyOptions {
  zThreshold?: number; // default 2.5
  minBaselinePoints?: number; // default 5
  minAbsoluteDeltaUsd?: number; // default 1.0
}

export interface CostAnomalyFinding {
  timestamp: string;
  costUsd: number;
  baselineMeanUsd: number;
  baselineStdDevUsd: number;
  zScore: number;
  deltaUsd: number;
  severity: 'warning' | 'critical';
}

export interface CostAnomalyReport {
  resourceId: string;
  totalPoints: number;
  anomalies: CostAnomalyFinding[];
  meanUsd: number;
  stdDevUsd: number;
}

export class FinOpsZScoreAnomalyDetector {
  private readonly zThreshold: number;
  private readonly minBaselinePoints: number;
  private readonly minAbsoluteDeltaUsd: number;

  constructor(options: ZScoreAnomalyOptions = {}) {
    this.zThreshold = options.zThreshold ?? 2.5;
    this.minBaselinePoints = options.minBaselinePoints ?? 5;
    this.minAbsoluteDeltaUsd = options.minAbsoluteDeltaUsd ?? 1.0;

    if (this.zThreshold <= 0) {
      throw new Error('zThreshold must be positive');
    }
    if (this.minBaselinePoints < 2) {
      throw new Error('minBaselinePoints must be at least 2');
    }
    if (this.minAbsoluteDeltaUsd < 0) {
      throw new Error('minAbsoluteDeltaUsd must be non-negative');
    }
  }

  detect(resourceId: string, series: CostDataPoint[]): CostAnomalyReport {
    if (!resourceId?.trim()) {
      throw new Error('resourceId is required');
    }
    if (series.length === 0) {
      return {
        resourceId,
        totalPoints: 0,
        anomalies: [],
        meanUsd: 0,
        stdDevUsd: 0,
      };
    }

    for (const point of series) {
      if (!Number.isFinite(point.costUsd) || point.costUsd < 0) {
        throw new Error('costUsd must be a finite non-negative number');
      }
    }

    const anomalies: CostAnomalyFinding[] = [];
    const baseline: number[] = [];

    for (const point of series) {
      if (baseline.length >= this.minBaselinePoints) {
        const { mean, stdDev } = this.computeStats(baseline);
        const deltaUsd = point.costUsd - mean;
        const zScore =
          stdDev === 0
            ? deltaUsd > 0
              ? Number.POSITIVE_INFINITY
              : 0
            : deltaUsd / stdDev;

        if (
          zScore >= this.zThreshold &&
          deltaUsd >= this.minAbsoluteDeltaUsd
        ) {
          anomalies.push({
            timestamp: point.timestamp,
            costUsd: point.costUsd,
            baselineMeanUsd: mean,
            baselineStdDevUsd: stdDev,
            zScore: Number.isFinite(zScore) ? zScore : 999,
            deltaUsd,
            severity: zScore >= this.zThreshold * 1.5 ? 'critical' : 'warning',
          });
          // Do not pollute rolling baseline with confirmed spike
          continue;
        }
      }
      baseline.push(point.costUsd);
    }

    const overall = this.computeStats(series.map((p) => p.costUsd));
    return {
      resourceId,
      totalPoints: series.length,
      anomalies,
      meanUsd: overall.mean,
      stdDevUsd: overall.stdDev,
    };
  }

  private computeStats(values: number[]): { mean: number; stdDev: number } {
    const n = values.length;
    if (n === 0) return { mean: 0, stdDev: 0 };
    const mean = values.reduce((acc, v) => acc + v, 0) / n;
    const variance =
      values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
    return { mean, stdDev: Math.sqrt(variance) };
  }
}
