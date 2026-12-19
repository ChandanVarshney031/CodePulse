import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CognitiveComplexityScorerService } from './cognitive-complexity-scorer.service.ts';

describe('CognitiveComplexityScorerService (AST-ANALYZER-01)', () => {
  it('assigns higher complexity penalties to deeply nested branches', () => {
    const scorer = new CognitiveComplexityScorerService();
    const simple = scorer.analyzeSource('function id(x) { return x; }');
    const nested = scorer.analyzeSource(`
      function check(a, b) {
        if (a) {
          for (const x of b) {
            if (x > 0 && x < 10) { return x; }
          }
        }
      }
    `);
    assert.strictEqual(simple.rating, 'LOW');
    assert.ok(nested.score > simple.score);
    assert.ok(nested.maxNestingDepth >= 2);
  });
});
