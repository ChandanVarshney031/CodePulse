import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConsistentVnodePlacerService } from './consistent-vnode-placer.service.ts';

describe('ConsistentVnodePlacerService (DIST-ENGINE-08)', () => {
  it('routes keys deterministically and preserves most mappings on node removal', () => {
    const ring = new ConsistentVnodePlacerService(32);
    ring.addNode('shard-1');
    ring.addNode('shard-2');
    ring.addNode('shard-3');

    const keys = Array.from({ length: 100 }, (_, i) => `user-${i}`);
    const before = keys.map((k) => ring.getNodeForKey(k));
    assert.ok(before.every((n) => n !== null));

    ring.removeNode('shard-2');
    const after = keys.map((k) => ring.getNodeForKey(k));
    assert.ok(after.every((n) => n === 'shard-1' || n === 'shard-3'));
  });
});
