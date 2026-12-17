import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { TanStackQueryRetryGovernorService } from './tanstack-query-retry-governor.service.ts';

describe('TanStackQueryRetryGovernorService [L2-ERROR-RETRY-OFFLINE-053]', () => {
  const governor = new TanStackQueryRetryGovernorService({ maxRetries: 3, baseDelayMs: 500 });

  test('permits retry for 500 server error and network failures', () => {
    assert.equal(governor.shouldRetry(0, { status: 500 }), true);
    assert.equal(governor.shouldRetry(1, { code: 'ECONNRESET' }), true);
  });

  test('aborts retry immediately for 404 and 401 errors', () => {
    assert.equal(governor.shouldRetry(0, { status: 404 }), false);
    assert.equal(governor.shouldRetry(0, { status: 401 }), false);
  });

  test('stops retrying when maxRetries threshold is reached', () => {
    assert.equal(governor.shouldRetry(3, { status: 503 }), false);
  });

  test('honors maxRetries: 0 and guards nullish errors and NaN failureCount (Issue #8177)', () => {
    const noRetry = new TanStackQueryRetryGovernorService({ maxRetries: 0 });
    assert.equal(noRetry.shouldRetry(0, { status: 503 }), false);

    assert.equal(governor.shouldRetry(0, undefined), true);
    assert.equal(governor.shouldRetry(0, null), true);
    assert.equal(governor.shouldRetry(NaN, { status: 503 }), false);
    assert.equal(governor.shouldRetry(-1, { status: 503 }), false);
  });

  test('caps jittered retry delay at maxDelayMs and handles invalid attemptIndex (Issue #8177)', () => {
    const capped = new TanStackQueryRetryGovernorService({
      baseDelayMs: 1000,
      maxDelayMs: 15000,
    });
    for (let i = 0; i < 50; i++) {
      const delay = capped.calculateRetryDelay(10);
      assert.ok(delay <= 15000, `Expected delay <= 15000, got ${delay}`);
    }
    const invalidDelay = capped.calculateRetryDelay(NaN);
    assert.ok(Number.isFinite(invalidDelay) && invalidDelay >= 1000 && invalidDelay <= 15000);
  });
});
