import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WebsocketFrameCoalescerService } from './websocket-frame-coalescer.service.ts';

describe('WebsocketFrameCoalescerService (NET-MESH-04)', () => {
  it('batches frames until maxBytes threshold and flushes cleanly', () => {
    const coal = new WebsocketFrameCoalescerService(10);
    assert.strictEqual(coal.enqueueFrame('room-1', 'abcd'), null);
    const flushed = coal.enqueueFrame('room-1', 'efghij');
    assert.deepStrictEqual(flushed, ['abcd', 'efghij']);
    assert.deepStrictEqual(coal.flushChannel('room-1'), []);
  });
});
