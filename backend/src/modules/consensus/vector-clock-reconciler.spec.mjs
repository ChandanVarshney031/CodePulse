import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VectorClockReconcilerService } from './vector-clock-reconciler.service.ts';

describe('VectorClockReconcilerService (DIST-ENGINE-03)', () => {
  it('detects causal dominance and concurrent sibling writes', () => {
    const vc = new VectorClockReconcilerService();
    const base = { a: 1, b: 1 };
    const childA = vc.increment(base, 'a');
    const childB = vc.increment(base, 'b');

    assert.strictEqual(vc.compare(base, childA), 'BEFORE');
    assert.strictEqual(vc.compare(childA, base), 'AFTER');
    assert.strictEqual(vc.compare(childA, childB), 'CONCURRENT');
    assert.deepStrictEqual(vc.merge(childA, childB), { a: 2, b: 2 });
  });
});
