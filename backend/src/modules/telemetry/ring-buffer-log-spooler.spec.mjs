import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RingBufferLogSpoolerService } from './ring-buffer-log-spooler.service.ts';

describe('RingBufferLogSpoolerService (TELEMETRY-PIPE-06)', () => {
  it('evicts oldest entries when capacity is exceeded and drains in FIFO order', () => {
    const spool = new RingBufferLogSpoolerService(3);
    spool.push(1);
    spool.push(2);
    spool.push(3);
    spool.push(4);
    spool.push(5);

    assert.strictEqual(spool.getDroppedCount(), 2);
    assert.deepStrictEqual(spool.drain(), [3, 4, 5]);
    assert.deepStrictEqual(spool.drain(), []);
  });
});
