import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BatchCoalescingWindowService } from './batch-coalescing-window.service.ts';

describe('BatchCoalescingWindowService (QUEUE-SCHED-07)', () => {
  it('flushes on maxBatchSize or when maxWaitMs expires', () => {
    const batcher = new BatchCoalescingWindowService(2, 100);
    assert.strictEqual(batcher.add('e1', 1000), null);
    assert.deepStrictEqual(batcher.add('e2', 1010), ['e1', 'e2']);

    assert.strictEqual(batcher.add('e3', 2000), null);
    assert.strictEqual(batcher.flushIfExpired(2050), null);
    assert.deepStrictEqual(batcher.flushIfExpired(2150), ['e3']);
  });
});
