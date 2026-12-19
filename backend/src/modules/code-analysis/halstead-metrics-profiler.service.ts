/**
 * Halstead Software Science Metrics Calculator [AST-ANALYZER-06]
 * Computes vocabulary, program length, volume, difficulty, and estimated effort.
 */

export interface HalsteadMetrics {
  vocabulary: number;
  length: number;
  volume: number;
  difficulty: number;
  effort: number;
}

export class HalsteadMetricsProfilerService {
  public compute(operators: string[], operands: string[]): HalsteadMetrics {
    const n1 = new Set(operators).size;
    const n2 = new Set(operands).size;
    const totalN1 = operators.length;
    const totalN2 = operands.length;

    const vocabulary = n1 + n2;
    const length = totalN1 + totalN2;
    const volume = vocabulary > 1 ? length * Math.log2(vocabulary) : 0;
    const difficulty = n2 > 0 ? (n1 / 2) * (totalN2 / n2) : 0;
    const effort = difficulty * volume;

    return { vocabulary, length, volume, difficulty, effort };
  }
}
