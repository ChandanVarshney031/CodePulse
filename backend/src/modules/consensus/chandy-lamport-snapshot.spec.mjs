import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ChandyLamportSnapshotService } from './chandy-lamport-snapshot.service.ts';

describe('ChandyLamportSnapshotService (DIST-ENGINE-06)', () => {
  it('records in-flight messages until all incoming channel markers arrive', () => {
    const svc = new ChandyLamportSnapshotService();
    const snap = svc.initiate('snap-1', { balance: 100 }, ['p1', 'p2']);
    svc.recordInFlight('snap-1', 'p1', { delta: -20 });
    assert.strictEqual(svc.receiveMarker('snap-1', 'p1'), false);
    svc.recordInFlight('snap-1', 'p1', { delta: 50 }); // ignored after marker
    assert.strictEqual(svc.receiveMarker('snap-1', 'p2'), true);
    assert.strictEqual(snap.channels.p1.inFlightMessages.length, 1);
  });
});
