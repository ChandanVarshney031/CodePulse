/**
 * McCabe Cyclomatic Complexity Auditor [AST-ANALYZER-02]
 * Computes V(G) = 1 + decision_points to flag functions exceeding testability limits.
 */

export class CyclomaticBranchAuditorService {
  private readonly maxAllowed: number;

  constructor(maxAllowed = 10) {
    this.maxAllowed = maxAllowed;
  }

  public computeCyclomatic(source: string): { complexity: number; compliant: boolean } {
    const decisionTokens =
      source.match(/\b(if|else\s+if|case|for|while|catch)\b|&&|\|\||\?/g) ?? [];
    const complexity = 1 + decisionTokens.length;
    return { complexity, compliant: complexity <= this.maxAllowed };
  }
}
