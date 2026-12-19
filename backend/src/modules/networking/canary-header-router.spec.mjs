import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CanaryHeaderRouterService } from './canary-header-router.service.ts';

describe('CanaryHeaderRouterService (NET-MESH-10)', () => {
  it('honors header overrides and deterministic percentage bucketing', () => {
    const router = new CanaryHeaderRouterService(0);
    assert.strictEqual(router.route('user-1'), 'STABLE');
    assert.strictEqual(router.route('user-1', 'always'), 'CANARY');

    router.setCanaryWeight(100);
    assert.strictEqual(router.route('user-1'), 'CANARY');
    assert.strictEqual(router.route('user-1', 'never'), 'STABLE');
  });
});
