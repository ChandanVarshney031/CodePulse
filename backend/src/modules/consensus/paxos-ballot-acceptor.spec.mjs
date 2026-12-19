import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PaxosBallotAcceptorService } from './paxos-ballot-acceptor.service.ts';

describe('PaxosBallotAcceptorService (DIST-ENGINE-07)', () => {
  it('enforces monotonic ballot promises and returns prior accepted value', () => {
    const acceptor = new PaxosBallotAcceptorService();
    const p1 = acceptor.prepare(10);
    assert.strictEqual(p1.promised, true);
    assert.strictEqual(acceptor.accept(10, 'cmd-A'), true);

    // Lower ballot rejected
    assert.strictEqual(acceptor.prepare(5).promised, false);
    assert.strictEqual(acceptor.accept(5, 'cmd-B'), false);

    // Higher ballot returns previously accepted value
    const p2 = acceptor.prepare(12);
    assert.strictEqual(p2.promised, true);
    assert.strictEqual(p2.acceptedBallot, 10);
    assert.strictEqual(p2.acceptedValue, 'cmd-A');
  });
});
