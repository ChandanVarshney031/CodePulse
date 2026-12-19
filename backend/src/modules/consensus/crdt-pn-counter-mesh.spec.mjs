import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CrdtPnCounterMeshService } from './crdt-pn-counter-mesh.service.ts';

describe('CrdtPnCounterMeshService [DIST-ENGINE-09]', () => {
  it('converges commutatively, associatively, and idempotently across replicas', () => {
    const a = new CrdtPnCounterMeshService('replica-a');
    const b = new CrdtPnCounterMeshService('replica-b');
    const c = new CrdtPnCounterMeshService('replica-c');

    a.increment(5);
    a.decrement(1);
    b.increment(3);
    b.decrement(2);
    c.increment(4);

    a.merge(b.snapshot());
    a.merge(c.snapshot());
    a.merge(b.snapshot()); // idempotent re-merge

    c.merge(b.snapshot());
    c.merge(a.snapshot());

    assert.equal(a.value(), 9);
    assert.equal(c.value(), 9);
    assert.deepEqual(a.snapshot(), c.snapshot());
  });

  it('rejects negative deltas and malformed remote counts', () => {
    const node = new CrdtPnCounterMeshService('replica-a');
    assert.throws(() => node.increment(-1), RangeError);
    assert.throws(() => node.decrement(1.5), RangeError);
    assert.throws(
      () => node.merge({ increments: { 'replica-b': -5 }, decrements: {} }),
      RangeError,
    );
  });
});
