import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ExponentialJitterBackoffService } from './exponential-jitter-backoff.service.ts';

describe('ExponentialJitterBackoffService (QUEUE-SCHED-04)', () => {
  it('caps exponential delay and triggers DLQ at maxAttempts', () => {
    const backoff = new ExponentialJitterBackoffService(100, 1000, 4);
    assert.strictEqual(backoff.computeDelayMs(1, 1), 100);
    assert.strictEqual(backoff.computeDelayMs(3, 0.5), 200);
    assert.strictEqual(backoff.computeDelayMs(10, 1), 1000);
    assert.strictEqual(backoff.shouldDeadLetter(3), false);
    assert.strictEqual(backoff.shouldDeadLetter(4), true);
  });
});
