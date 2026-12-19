import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LeaderEpochFencingService } from './leader-epoch-fencing.service.ts';

describe('LeaderEpochFencingService (DIST-ENGINE-10)', () => {
  it('blocks zombie leader writes from superseded epochs', () => {
    const fence = new LeaderEpochFencingService();
    assert.strictEqual(fence.advanceEpoch('p0', 'leader-1', 1), true);
    assert.strictEqual(fence.advanceEpoch('p0', 'leader-2', 2), true);

    const stale = fence.authorizeWrite({ partitionId: 'p0', leaderId: 'leader-1', epoch: 1 });
    assert.strictEqual(stale.allowed, false);

    const valid = fence.authorizeWrite({ partitionId: 'p0', leaderId: 'leader-2', epoch: 2 });
    assert.strictEqual(valid.allowed, true);
  });
});
