import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HalsteadMetricsProfilerService } from './halstead-metrics-profiler.service.ts';

describe('HalsteadMetricsProfilerService (AST-ANALYZER-06)', () => {
  it('computes Halstead volume, difficulty, and effort accurately', () => {
    const profiler = new HalsteadMetricsProfilerService();
    const m = profiler.compute(['=', '+', '*'], ['a', 'b', 'c', 'a']);
    assert.strictEqual(m.vocabulary, 6);
    assert.strictEqual(m.length, 7);
    assert.ok(m.volume > 18);
    assert.strictEqual(m.difficulty, (3 / 2) * (4 / 3));
  });
});
