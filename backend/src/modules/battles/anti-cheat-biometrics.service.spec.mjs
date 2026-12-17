import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

class AntiCheatBiometricsTester {
  calculateShannonEntropy(values, binSize = 10) {
    const validValues = (Array.isArray(values) ? values : []).filter(
      (v) => typeof v === 'number' && Number.isFinite(v),
    );
    if (validValues.length === 0) return 0;

    const safeBinSize =
      typeof binSize === 'number' && Number.isFinite(binSize) && binSize > 0
        ? binSize
        : 10;

    const bins = new Map();
    for (const v of validValues) {
      const bin = Math.floor(v / safeBinSize);
      bins.set(bin, (bins.get(bin) || 0) + 1);
    }

    let entropy = 0;
    const total = validValues.length;
    for (const count of bins.values()) {
      const p = count / total;
      entropy -= p * Math.log2(p);
    }
    return Number(entropy.toFixed(4));
  }

  computeStats(values) {
    const validValues = (Array.isArray(values) ? values : []).filter(
      (v) => typeof v === 'number' && Number.isFinite(v),
    );
    if (validValues.length === 0) return { mean: 0, stdDev: 0 };
    const mean = validValues.reduce((a, b) => a + b, 0) / validValues.length;
    const variance =
      validValues.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / validValues.length;
    return {
      mean: Number(mean.toFixed(2)),
      stdDev: Number(Math.sqrt(variance).toFixed(2)),
    };
  }

  analyzeKeystrokeBiometrics(samples) {
    const flaggedReasons = [];
    let anomalyScore = 0;

    const validDwellTimes = samples
      .map((s) => s.dwellTime)
      .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const validFlightTimes = samples
      .map((s) => s.flightTime)
      .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);

    if (
      validDwellTimes.length !== samples.length ||
      validFlightTimes.length !== samples.length
    ) {
      flaggedReasons.push('Tampered keystroke biometric telemetry detected');
      anomalyScore += 0.35;
    }

    const dwellStats = this.computeStats(validDwellTimes);
    if (dwellStats.stdDev < 3.0 && validDwellTimes.length > 15) {
      flaggedReasons.push('Unnaturally rigid dwell time detected');
      anomalyScore += 0.35;
    }

    const flightEntropy = this.calculateShannonEntropy(validFlightTimes, 15);
    if (flightEntropy < 1.0 && validFlightTimes.length > 20) {
      flaggedReasons.push('Low typing entropy');
      anomalyScore += 0.4;
    }

    const microIntervals = validFlightTimes.filter((t) => t >= 0 && t < 10).length;
    if (validFlightTimes.length > 0 && microIntervals / validFlightTimes.length > 0.4) {
      flaggedReasons.push('Excessive sub-10ms keystroke flight intervals');
      anomalyScore += 0.3;
    }

    const cheatProbability = Math.min(1.0, Number(anomalyScore.toFixed(3)));
    return {
      cheatProbability,
      isFlagged: cheatProbability >= 0.65,
      dwellMean: dwellStats.mean,
      dwellStdDev: dwellStats.stdDev,
      flaggedReasons,
    };
  }
}

describe('AntiCheatBiometricsService NaN & 0ms Hardening (Issue #8159)', () => {
  it('flags robotic 0ms bursts even when NaN/negative samples are injected', () => {
    const svc = new AntiCheatBiometricsTester();
    const samples = Array.from({ length: 20 }, (_, i) => ({
      key: 'a',
      dwellTime: 50,
      flightTime: 0,
      timestamp: i * 50,
    }));
    samples.push({ key: 'b', dwellTime: NaN, flightTime: -5, timestamp: 1050 });

    const res = svc.analyzeKeystrokeBiometrics(samples);
    assert.equal(res.isFlagged, true);
    assert.equal(Number.isFinite(res.dwellMean), true);
    assert.equal(Number.isFinite(res.dwellStdDev), true);
    assert.ok(res.flaggedReasons.some((r) => r.includes('Tampered')));
    assert.ok(res.flaggedReasons.some((r) => r.includes('sub-10ms')));
  });

  it('guards binSize and filters non-finite numbers in entropy/stats', () => {
    const svc = new AntiCheatBiometricsTester();
    assert.equal(svc.calculateShannonEntropy([NaN, Infinity], 0), 0);
    assert.deepEqual(svc.computeStats([NaN, 10, 20]), { mean: 15, stdDev: 5 });
  });
});
