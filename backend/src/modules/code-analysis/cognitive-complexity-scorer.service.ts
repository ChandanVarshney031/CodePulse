/**
 * Cognitive Complexity Scorer [AST-ANALYZER-01]
 * Evaluates control-flow breaks and nesting penalties to rate maintainability.
 */

export interface ComplexityAssessment {
  score: number;
  maxNestingDepth: number;
  rating: 'LOW' | 'MODERATE' | 'HIGH';
}

export class CognitiveComplexityScorerService {
  public analyzeSource(source: string): ComplexityAssessment {
    const lines = source.split(/\r?\n/);
    let score = 0;
    let nesting = 0;
    let maxNestingDepth = 0;

    const branchRe = /\b(if|else\s+if|for|while|switch|catch)\b|\?\s*[^:]+:/g;
    const logicalRe = /(&&|\|\|)/g;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const branches = line.match(branchRe) ?? [];
      for (const _ of branches) {
        score += 1 + nesting;
      }
      const logicals = line.match(logicalRe) ?? [];
      score += logicals.length;

      const opens = (line.match(/\{/g) ?? []).length;
      const closes = (line.match(/\}/g) ?? []).length;
      nesting = Math.max(0, nesting + opens - closes);
      if (nesting > maxNestingDepth) maxNestingDepth = nesting;
    }

    const rating = score <= 5 ? 'LOW' : score <= 15 ? 'MODERATE' : 'HIGH';
    return { score, maxNestingDepth, rating };
  }
}
