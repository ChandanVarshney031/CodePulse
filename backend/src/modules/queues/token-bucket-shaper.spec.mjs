import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TokenBucketShaperService } from './token-bucket-shaper.service.ts';

describe('TokenBucketShaperService (QUEUE-SCHED-01)', () => {
  it('allows burst up to capacity and refills tokens over time', () => {
    const shaper = new TokenBucketShaperService(3, 2);
    assert.strictEqual(shaper.tryConsume('t1', 2, 1000), true);
    assert.strictEqual(shaper.tryConsume('t1', 2, 1000), false);
    // After 500ms at 2/sec -> +1 token (total 2)
    assert.strictEqual(shaper.tryConsume('t1', 2, 1500), true);
  });
});
