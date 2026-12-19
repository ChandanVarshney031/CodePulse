import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GossipMembershipRingService } from './gossip-membership-ring.service.ts';

describe('GossipMembershipRingService (DIST-ENGINE-02)', () => {
  it('transitions suspect peers to dead once suspicion timeout elapses', () => {
    const ring = new GossipMembershipRingService(2000);
    ring.join('n1', '10.0.0.1:7946', 1000);
    ring.join('n2', '10.0.0.2:7946', 1000);

    assert.strictEqual(ring.markSuspect('n2', 1, 1500), true);
    assert.deepStrictEqual(ring.reapExpiredSuspects(3000), []);
    assert.deepStrictEqual(ring.reapExpiredSuspects(3500), ['n2']);
    assert.strictEqual(ring.getAlivePeers().length, 1);
  });

  it('allows a suspected node to refute with a higher incarnation number', () => {
    const ring = new GossipMembershipRingService(2000);
    ring.join('n1', '10.0.0.1:7946', 1000);
    ring.markSuspect('n1', 1, 1200);
    assert.strictEqual(ring.refuteSuspicion('n1', 2, 1400), true);
    assert.deepStrictEqual(ring.reapExpiredSuspects(5000), []);
    assert.strictEqual(ring.getAlivePeers()[0].incarnation, 2);
  });
});
