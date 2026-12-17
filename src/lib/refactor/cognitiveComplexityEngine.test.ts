import { describe, it, expect } from 'vitest';
import {
  calculateCognitiveComplexity,
  reduceCognitiveComplexity,
} from './cognitiveComplexityEngine';

describe('cognitiveComplexityEngine (#7840)', () => {
  it('computes cognitive complexity accurately without web-tree-sitter installed', () => {
    const sample = `
function processItems(items: number[]) {
  let sum = 0;
  for (const item of items) {
    if (item > 0 && item < 100) {
      sum += item;
    }
  }
  return sum;
}
`;
    const metrics = calculateCognitiveComplexity(sample);
    expect(metrics.score).toBeGreaterThan(0);
    expect(metrics.decisionPoints).toBeGreaterThan(0);
  });

  it('gracefully falls back when optional web-tree-sitter runtime module is absent', async () => {
    const report = await reduceCognitiveComplexity(`
function check(a: boolean, b: boolean) {
  if (a) {
    if (b) {
      return 1;
    }
  }
  return 0;
}
`);
    expect(report).toBeDefined();
    expect(report.parserBackend).toBe('structural_cst_fallback');
    expect(report.beforeComplexity).toBeGreaterThan(0);
  });
});
