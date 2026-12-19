import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PriorityAgingHeapService } from './priority-aging-heap.service.ts';

describe('PriorityAgingHeapService (QUEUE-SCHED-06)', () => {
  it('promotes older low-priority tasks to prevent starvation', () => {
    const pq = new PriorityAgingHeapService(2);
    pq.enqueue({ id: 'old-low', basePriority: 1, enqueuedAtMs: 0, payload: 'a' });
    pq.enqueue({ id: 'new-high', basePriority: 5, enqueuedAtMs: 9000, payload: 'b' });

    const first = pq.popNext(10_000);
    assert.strictEqual(first?.id, 'old-low');
  });
});
