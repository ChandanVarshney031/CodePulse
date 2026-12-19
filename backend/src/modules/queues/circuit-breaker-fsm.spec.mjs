import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CircuitBreakerFsmService } from './circuit-breaker-fsm.service.ts';

describe('CircuitBreakerFsmService (QUEUE-SCHED-05)', () => {
  it('opens on threshold failures and recovers through HALF_OPEN', () => {
    const cb = new CircuitBreakerFsmService(2, 1000);
    assert.strictEqual(cb.canExecute(100), true);
    cb.recordFailure(100);
    assert.strictEqual(cb.recordFailure(200), 'OPEN');
    assert.strictEqual(cb.canExecute(500), false);
    assert.strictEqual(cb.getState(1250), 'HALF_OPEN');
    cb.recordSuccess();
    assert.strictEqual(cb.getState(1300), 'CLOSED');
  });
});
