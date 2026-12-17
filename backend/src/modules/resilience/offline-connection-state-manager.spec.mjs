import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { OfflineConnectionStateManagerService } from './offline-connection-state-manager.service.ts';

describe('OfflineConnectionStateManagerService [L2-ERROR-RETRY-OFFLINE-052]', () => {
  const manager = new OfflineConnectionStateManagerService();

  test('transitions to OFFLINE and shows alert banner', () => {
    manager.setOffline();
    assert.equal(manager.getState(), 'OFFLINE');
    assert.equal(manager.isBannerVisible(), true);
  });

  test('buffers actions while offline and drains upon reconnecting to ONLINE', () => {
    manager.setOffline();
    manager.bufferAction({ type: 'SUBMIT_CODE', payload: { code: 'let x = 1;' } });
    assert.equal(manager.getBufferedCount(), 1);

    const drained = manager.setOnline();
    assert.equal(manager.getState(), 'ONLINE');
    assert.equal(manager.isBannerVisible(), false);
    assert.equal(drained.length, 1);
    assert.equal(drained[0].type, 'SUBMIT_CODE');
    assert.equal(manager.getBufferedCount(), 0);
  });

  test('buffers actions during RECONNECTING state and generates UUIDs (Issue #8171)', () => {
    const svc = new OfflineConnectionStateManagerService();
    assert.equal(svc.bufferAction({ type: 'ONLINE_NOOP', payload: {} }), false);

    svc.setOffline();
    svc.setReconnecting();
    assert.equal(svc.getState(), 'RECONNECTING');

    const queued = svc.bufferAction({
      type: 'SUBMIT_CODE',
      payload: { code: 'return 42;' },
    });
    assert.equal(queued, true);
    assert.equal(svc.getBufferedCount(), 1);

    const drained = svc.setOnline();
    assert.equal(drained.length, 1);
    assert.match(drained[0].id, /^[0-9a-f-]{36}$/i);
  });

  test('enforces maxBufferSize with FIFO eviction (Issue #8171)', () => {
    const bounded = new OfflineConnectionStateManagerService(2);
    bounded.setOffline();

    bounded.bufferAction({ type: 'A1', payload: { seq: 1 } });
    bounded.bufferAction({ type: 'A2', payload: { seq: 2 } });
    bounded.bufferAction({ type: 'A3', payload: { seq: 3 } });

    assert.equal(bounded.getBufferedCount(), 2);
    const drained = bounded.setOnline();
    assert.deepEqual(
      drained.map((a) => a.type),
      ['A2', 'A3'],
    );
  });
});
