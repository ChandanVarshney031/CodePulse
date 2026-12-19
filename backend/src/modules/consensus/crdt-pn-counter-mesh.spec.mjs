import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CrdtPnCounterMeshService } from './crdt-pn-counter-mesh.service.ts';

describe('CrdtPnCounterMeshService (DIST-ENGINE-09)', () => {
  it('converges identically under idempotent and commutative merges', () => {
    const a = new CrdtPnCounterMeshService();
    const b = new CrdtPnCounterMeshService();

    a.increment('node-a', 5);
    a.decrement('node-a', 2);
    b.increment('node-b', 10);
    b.decrement('node-b', 4);

    a.merge(b.snapshot());
    a.merge(b.snapshot()); // idempotent
    b.merge(a.snapshot());

    assert.strictEqual(a.value(), 9);
    assert.strictEqual(b.value(), 9);
  });
});
