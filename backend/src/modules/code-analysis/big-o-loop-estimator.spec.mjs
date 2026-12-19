import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BigOLoopEstimatorService } from './big-o-loop-estimator.service.ts';

describe('BigOLoopEstimatorService (AST-ANALYZER-10)', () => {
  it('classifies loop nesting depth into Big-O complexity tiers', () => {
    const est = new BigOLoopEstimatorService();
    assert.deepStrictEqual(est.estimate('return a + b;'), { maxLoopDepth: 0, complexity: 'O(1)' });
    assert.deepStrictEqual(
      est.estimate('for (let i = 0; i < n; i++) {\n for (let j = 0; j < n; j++) {\n }\n}'),
      { maxLoopDepth: 2, complexity: 'O(n^2)' },
    );
  });
});
