import { AntiCheatBiometricsService } from './anti-cheat-biometrics.service';

describe('AntiCheatBiometricsService Telemetry & 0ms Burst Hardening (Issue #8159)', () => {
  let service: AntiCheatBiometricsService;

  beforeEach(() => {
    service = new AntiCheatBiometricsService();
  });

  it('prevents NaN/negative keystroke values from masking robotic dwell variance and flags tampering', () => {
    const samples = Array.from({ length: 20 }, (_, i) => ({
      key: 'a',
      dwellTime: 50,
      flightTime: 0,
      timestamp: i * 50,
    }));
    samples.push({
      key: 'b',
      dwellTime: NaN,
      flightTime: -5,
      timestamp: 1050,
    });

    const result = service.analyzeKeystrokeBiometrics('usr-1', 'btl-1', samples, []);

    expect(result.isFlagged).toBe(true);
    expect(Number.isFinite(result.dwellMean)).toBe(true);
    expect(Number.isFinite(result.dwellStdDev)).toBe(true);
    expect(
      result.flaggedReasons.some((r) => r.includes('Tampered keystroke biometric telemetry')),
    ).toBe(true);
    expect(
      result.flaggedReasons.some((r) => r.includes('Excessive sub-10ms keystroke flight intervals')),
    ).toBe(true);
  });

  it('handles non-positive binSize and NaN values safely in calculateShannonEntropy and computeStats', () => {
    expect(service.calculateShannonEntropy([NaN, Infinity], 0)).toBe(0);
    expect(service.computeStats([NaN, 10, 20])).toEqual({ mean: 15, stdDev: 5 });
  });
});
