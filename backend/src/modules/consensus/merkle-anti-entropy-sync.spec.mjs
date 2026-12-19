import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MerkleAntiEntropySyncService } from './merkle-anti-entropy-sync.service.ts';

describe('MerkleAntiEntropySyncService (DIST-ENGINE-04)', () => {
  it('identifies only divergent buckets between two replica states', () => {
    const sync = new MerkleAntiEntropySyncService(8);
    const local = sync.computeDigests({ k1: 'v1', k2: 'v2', k3: 'v3' });
    const remoteSame = sync.computeDigests({ k1: 'v1', k2: 'v2', k3: 'v3' });
    const remoteDiff = sync.computeDigests({ k1: 'v1', k2: 'CHANGED', k3: 'v3' });

    assert.deepStrictEqual(sync.findDivergentBuckets(local, remoteSame), []);
    const diff = sync.findDivergentBuckets(local, remoteDiff);
    assert.strictEqual(diff.length, 1);
  });
});
