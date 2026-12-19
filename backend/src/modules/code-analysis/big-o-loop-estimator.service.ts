/**
 * Nested Loop & Recursion Depth Heuristic Estimator [AST-ANALYZER-10]
 * Estimates asymptotic time complexity class from loop nesting depth.
 */

export type ComplexityClass = 'O(1)' | 'O(n)' | 'O(n^2)' | 'O(n^3+)';

export class BigOLoopEstimatorService {
  public estimate(source: string): { maxLoopDepth: number; complexity: ComplexityClass } {
    let currentDepth = 0;
    let maxLoopDepth = 0;
    const loopStack: number[] = [];
    let braceDepth = 0;

    for (const rawLine of source.split(/\r?\n/)) {
      const line = rawLine.trim();
      const isLoop = /^\b(for|while)\b/.test(line);
      const opens = (line.match(/\{/g) ?? []).length;
      const closes = (line.match(/\}/g) ?? []).length;

      if (isLoop) {
        currentDepth += 1;
        loopStack.push(braceDepth + 1);
        if (currentDepth > maxLoopDepth) maxLoopDepth = currentDepth;
      }

      braceDepth += opens - closes;
      while (loopStack.length > 0 && braceDepth < loopStack[loopStack.length - 1]) {
        loopStack.pop();
        currentDepth = Math.max(0, currentDepth - 1);
      }
    }

    const complexity: ComplexityClass =
      maxLoopDepth === 0 ? 'O(1)' : maxLoopDepth === 1 ? 'O(n)' : maxLoopDepth === 2 ? 'O(n^2)' : 'O(n^3+)';
    return { maxLoopDepth, complexity };
  }
}
