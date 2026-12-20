import { FinOpsZScoreAnomalyDetector } from './finops-zscore-anomaly';

describe('FinOpsZScoreAnomalyDetector', () => {
  it('detects cost spikes above z-score and minimum delta thresholds', () => {
    const detector = new FinOpsZScoreAnomalyDetector({
      zThreshold: 2.5,
      minBaselinePoints: 5,
      minAbsoluteDeltaUsd: 5,
    });

    const report = detector.detect('aws-eks-prod', [
      { timestamp: '2026-12-01', costUsd: 100 },
      { timestamp: '2026-12-02', costUsd: 102 },
      { timestamp: '2026-12-03', costUsd: 98 },
      { timestamp: '2026-12-04', costUsd: 101 },
      { timestamp: '2026-12-05', costUsd: 99 },
      { timestamp: '2026-12-06', costUsd: 145 }, // spike
      { timestamp: '2026-12-07', costUsd: 100 }, // normal
    ]);

    expect(report.anomalies).toHaveLength(1);
    expect(report.anomalies[0].timestamp).toBe('2026-12-06');
    expect(report.anomalies[0].severity).toBe('critical');
    expect(report.anomalies[0].deltaUsd).toBeCloseTo(45, 5);
  });

  it('ignores tiny fluctuations below minAbsoluteDeltaUsd even with zero stdDev', () => {
    const detector = new FinOpsZScoreAnomalyDetector({
      zThreshold: 2,
      minBaselinePoints: 3,
      minAbsoluteDeltaUsd: 10,
    });

    const report = detector.detect('s3-bucket', [
      { timestamp: '2026-12-01', costUsd: 20 },
      { timestamp: '2026-12-02', costUsd: 20 },
      { timestamp: '2026-12-03', costUsd: 20 },
      { timestamp: '2026-12-04', costUsd: 21 },
    ]);

    expect(report.anomalies).toHaveLength(0);
  });

  it('handles empty series and validates options', () => {
    const detector = new FinOpsZScoreAnomalyDetector();
    const empty = detector.detect('rds-main', []);
    expect(empty.totalPoints).toBe(0);
    expect(empty.anomalies).toEqual([]);

    expect(() => new FinOpsZScoreAnomalyDetector({ zThreshold: 0 })).toThrow(
      'zThreshold must be positive',
    );
  });
});
