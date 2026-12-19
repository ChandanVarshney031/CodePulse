import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveConcurrencyAimdService } from './adaptive-concurrency-aimd.service.ts';

describe('AdaptiveConcurrencyAimdService (QUEUE-SCHED-02)', () => {
  it('applies additive increase on low RTT and multiplicative decrease on congestion', () => {
    const aimd = new AdaptiveConcurrencyAimdService(10, 2, 50, 100);
    assert.strictEqual(aimd.recordSample(40), 11);
    assert.strictEqual(aimd.recordSample(250), 7);
    assert.strictEqual(aimd.recordSample(50, true), 4);
  });
});
