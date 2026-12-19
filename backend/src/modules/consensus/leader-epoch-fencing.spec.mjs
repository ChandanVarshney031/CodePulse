import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LeaderEpochFencingService } from './leader-epoch-fencing.service.ts';

describe('LeaderEpochFencingService [DIST-ENGINE-10]', () => {
  it('accepts writes from the active leader and rejects stale epochs', () => {
    const fencing = new LeaderEpochFencingService(1, 'node-a');

    assert.deepEqual(fencing.validateWriteRequest(1, 'node-a'), {
      accepted: true,
      reason: 'accepted',
      currentEpoch: 1,
      currentLeaderId: 'node-a',
    });

    assert.equal(fencing.advanceEpoch(2, 'node-b'), true);
    assert.equal(fencing.advanceEpoch(2, 'node-c'), false);

    assert.deepEqual(fencing.validateWriteRequest(1, 'node-a'), {
      accepted: false,
      reason: 'stale_epoch',
      currentEpoch: 2,
      currentLeaderId: 'node-b',
    });
  });

  it('rejects split-brain writes at the same epoch from a different leader', () => {
    const fencing = new LeaderEpochFencingService(3, 'node-a');

    assert.deepEqual(fencing.validateWriteRequest(3, 'node-b'), {
      accepted: false,
      reason: 'leader_mismatch',
      currentEpoch: 3,
      currentLeaderId: 'node-a',
    });
  });

  it('advances fencing state monotonically on higher valid epoch and rejects negative epochs', () => {
    const fencing = new LeaderEpochFencingService(1, 'node-a');

    assert.deepEqual(fencing.validateWriteRequest(-1, 'node-a'), {
      accepted: false,
      reason: 'invalid_epoch',
      currentEpoch: 1,
      currentLeaderId: 'node-a',
    });

    assert.deepEqual(fencing.validateWriteRequest(5, 'node-c'), {
      accepted: true,
      reason: 'accepted',
      currentEpoch: 5,
      currentLeaderId: 'node-c',
    });
    assert.deepEqual(fencing.getState(), { currentEpoch: 5, currentLeaderId: 'node-c' });
  });
});
