import { Injectable, Logger } from '@nestjs/common';

export interface KeystrokeSample {
  key: string;
  dwellTime: number;
  flightTime: number;
  timestamp: number;
}

export interface BiometricsAnalysisResult {
  userId: string;
  battleId: string;
  cheatProbability: number; // 0.0 to 1.0
  isFlagged: boolean;
  shannonEntropy: number;
  dwellMean: number;
  dwellStdDev: number;
  flightMean: number;
  flightStdDev: number;
  flaggedReasons: string[];
}

@Injectable()
export class AntiCheatBiometricsService {
  private readonly logger = new Logger(AntiCheatBiometricsService.name);

  /**
   * Calculates Shannon Entropy of an array of numbers (e.g. interval distributions)
   */
  public calculateShannonEntropy(values: number[], binSize: number = 10): number {
    const validValues = (Array.isArray(values) ? values : []).filter(
      (v) => typeof v === 'number' && Number.isFinite(v),
    );
    if (validValues.length === 0) return 0;

    const safeBinSize =
      typeof binSize === 'number' && Number.isFinite(binSize) && binSize > 0
        ? binSize
        : 10;

    // Discretize values into bins
    const bins = new Map<number, number>();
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

  /**
   * Computes mean and standard deviation
   */
  public computeStats(values: number[]): { mean: number; stdDev: number } {
    const validValues = (Array.isArray(values) ? values : []).filter(
      (v) => typeof v === 'number' && Number.isFinite(v),
    );
    if (validValues.length === 0) return { mean: 0, stdDev: 0 };
    const mean = validValues.reduce((a, b) => a + b, 0) / validValues.length;
    const variance =
      validValues.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) /
      validValues.length;
    return {
      mean: Number(mean.toFixed(2)),
      stdDev: Number(Math.sqrt(variance).toFixed(2)),
    };
  }

  /**
   * Evaluates keystroke cadence and paste behavior to detect robotic input / macros / large dumps
   */
  public analyzeKeystrokeBiometrics(
    userId: string,
    battleId: string,
    samples: KeystrokeSample[],
    pasteEvents: Array<{ linesCount: number; charCount: number; timestamp: number }>,
  ): BiometricsAnalysisResult {
    const flaggedReasons: string[] = [];
    let anomalyScore = 0;

    // 1. Detect anomalous paste bursts (> 20 lines)
    const massivePastes = pasteEvents.filter((p) => p.linesCount >= 20);
    if (massivePastes.length > 0) {
      flaggedReasons.push(
        `Suspicious clipboard paste detected: ${massivePastes.length} event(s) exceeding 20 lines inserted without typing cadence`,
      );
      anomalyScore += 0.45 * Math.min(massivePastes.length, 2);
    }

    const rawSamples = Array.isArray(samples) ? samples : [];
    const validDwellTimes = rawSamples
      .map((s) => s.dwellTime)
      .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const validFlightTimes = rawSamples
      .map((s) => s.flightTime)
      .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);

    if (
      validDwellTimes.length !== rawSamples.length ||
      validFlightTimes.length !== rawSamples.length
    ) {
      flaggedReasons.push(
        'Tampered keystroke biometric telemetry detected (non-finite or negative timing)',
      );
      anomalyScore += 0.35;
    }

    if (validDwellTimes.length >= 10 && validFlightTimes.length >= 10) {
      const dwellStats = this.computeStats(validDwellTimes);
      const flightStats = this.computeStats(validFlightTimes);

      // Shannon entropy of flight times
      const flightEntropy = this.calculateShannonEntropy(validFlightTimes, 15);

      // Programmatic input / macro scripts typically have unnaturally low standard deviation or low entropy
      if (dwellStats.stdDev < 3.0 && validDwellTimes.length > 15) {
        flaggedReasons.push(
          `Unnaturally rigid dwell time detected (stdDev: ${dwellStats.stdDev}ms)`,
        );
        anomalyScore += 0.35;
      }

      if (flightEntropy < 1.0 && validFlightTimes.length > 20) {
        flaggedReasons.push(
          `Low typing entropy indicating automated macro playback (Shannon entropy: ${flightEntropy})`,
        );
        anomalyScore += 0.4;
      }

      // Fast typing check: 0ms or sub-10ms cadence bursts
      const microIntervals = validFlightTimes.filter((t) => t >= 0 && t < 10).length;
      if (microIntervals / validFlightTimes.length > 0.4) {
        flaggedReasons.push(`Excessive sub-10ms keystroke flight intervals`);
        anomalyScore += 0.3;
      }

      const cheatProbability = Math.min(1.0, Number(anomalyScore.toFixed(3)));
      const isFlagged = cheatProbability >= 0.65;

      if (isFlagged) {
        this.logger.warn(
          `[ANTI-CHEAT ALERT] User ${userId} in Battle ${battleId} flagged with probability ${cheatProbability}: ${flaggedReasons.join('; ')}`,
        );
      }

      return {
        userId,
        battleId,
        cheatProbability,
        isFlagged,
        shannonEntropy: flightEntropy,
        dwellMean: dwellStats.mean,
        dwellStdDev: dwellStats.stdDev,
        flightMean: flightStats.mean,
        flightStdDev: flightStats.stdDev,
        flaggedReasons,
      };
    }

    const cheatProbability = Math.min(1.0, Number(anomalyScore.toFixed(3)));
    return {
      userId,
      battleId,
      cheatProbability,
      isFlagged: cheatProbability >= 0.65,
      shannonEntropy: 0,
      dwellMean: 0,
      dwellStdDev: 0,
      flightMean: 0,
      flightStdDev: 0,
      flaggedReasons,
    };
  }
}
