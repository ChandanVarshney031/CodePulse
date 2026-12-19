import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IdempotentFenceStoreService } from './idempotent-fence-store.service.ts';

describe('IdempotentFenceStoreService (QUEUE-SCHED-10)', () => {
  it('blocks concurrent duplicates and replays cached responses after completion', () => {
    const store = new IdempotentFenceStoreService(5000);
    assert.strictEqual(store.begin('req-1', 100).status, 'ACQUIRED');
    assert.strictEqual(store.begin('req-1', 200).status, 'IN_FLIGHT');
    store.complete('req-1', 'ok-receipt', 300);
    const replay = store.begin('req-1', 400);
    assert.strictEqual(replay.status, 'REPLAY');
    assert.strictEqual(replay.result, 'ok-receipt');
  });
});
