import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WeightedFairQueuingService } from './weighted-fair-queuing.service.ts';

describe('WeightedFairQueuingService (QUEUE-SCHED-03)', () => {
  it('allocates more turns to higher-weight tenant queues', () => {
    const sched = new WeightedFairQueuingService();
    sched.registerTenant('gold', 3);
    sched.registerTenant('free', 1);

    for (let i = 0; i < 4; i++) {
      sched.enqueue('gold', { id: `g${i}`, cost: 1 });
      sched.enqueue('free', { id: `f${i}`, cost: 1 });
    }

    const picked = [];
    for (let i = 0; i < 4; i++) {
      const next = sched.dequeueNext();
      if (next) picked.push(next.tenantId);
    }
    assert.deepStrictEqual(picked, ['gold', 'gold', 'gold', 'free']);
  });
});
