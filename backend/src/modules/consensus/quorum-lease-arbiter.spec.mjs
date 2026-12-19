import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { QuorumLeaseArbiterService } from './quorum-lease-arbiter.service.ts';

describe('QuorumLeaseArbiterService (DIST-ENGINE-01)', () => {
  it('requires a strict majority quorum before issuing a fencing token', () => {
    const arbiter = new QuorumLeaseArbiterService(5, 5000);
    assert.strictEqual(arbiter.quorumSize, 3);

    const denied = arbiter.acquireLease('lock-a', 'node-1', ['v1', 'v2'], 1000);
    assert.strictEqual(denied, null);

    const granted = arbiter.acquireLease('lock-a', 'node-1', ['v1', 'v2', 'v3'], 1000);
    assert.ok(granted);
    assert.strictEqual(granted.fencingToken, 1);
    assert.strictEqual(arbiter.validateFencingToken('lock-a', 1, 2000), true);
  });

  it('rejects stale tokens and allows takeover after lease expiry', () => {
    const arbiter = new QuorumLeaseArbiterService(3, 1000);
    const first = arbiter.acquireLease('res', 'holder-a', ['n1', 'n2'], 100);
    assert.ok(first);

    // Contended before expiry
    assert.strictEqual(arbiter.acquireLease('res', 'holder-b', ['n1', 'n2'], 500), null);

    // Takeover after expiry yields higher monotonic fencing token
    const second = arbiter.acquireLease('res', 'holder-b', ['n1', 'n2'], 1200);
    assert.ok(second);
    assert.strictEqual(second.fencingToken, 2);
    assert.strictEqual(arbiter.validateFencingToken('res', 1, 1300), false);
    assert.strictEqual(arbiter.validateFencingToken('res', 2, 1300), true);
  });
});
