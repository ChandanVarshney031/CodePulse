import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LeaseHeartbeatReaperService } from './lease-heartbeat-reaper.service.ts';

describe('LeaseHeartbeatReaperService (QUEUE-SCHED-08)', () => {
  it('extends lease on heartbeat and reclaims expired orphaned jobs', () => {
    const reaper = new LeaseHeartbeatReaperService(1000);
    assert.strictEqual(reaper.claim('job-1', 'w1', 100), true);
    assert.strictEqual(reaper.renew('job-1', 'w1', 600), true);
    assert.deepStrictEqual(reaper.reapOrphaned(1200), []);
    assert.deepStrictEqual(reaper.reapOrphaned(1700), ['job-1']);
  });
});
