import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LeakyBucketEgressService } from './leaky-bucket-egress.service.ts';

describe('LeakyBucketEgressService (NET-MESH-01)', () => {
  it('enforces bucket capacity and leaks at steady drain rate', () => {
    const pacer = new LeakyBucketEgressService(5, 2, 1000);
    assert.strictEqual(pacer.admit(4, 1000).accepted, true);
    assert.strictEqual(pacer.admit(2, 1000).accepted, false);
    // After 1s at 2/sec, water drops from 4 to 2 -> admitting 2 succeeds
    assert.strictEqual(pacer.admit(2, 2000).accepted, true);
  });
});
