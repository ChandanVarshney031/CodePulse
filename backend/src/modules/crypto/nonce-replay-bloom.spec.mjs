import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NonceReplayBloomService } from './nonce-replay-bloom.service.ts';

describe('NonceReplayBloomService (CRYPTO-GUARD-08)', () => {
  it('rejects replayed nonces within TTL and allows reuse after expiry', () => {
    const guard = new NonceReplayBloomService(1000);
    assert.strictEqual(guard.acceptNonce('nonce-1', 100), true);
    assert.strictEqual(guard.acceptNonce('nonce-1', 500), false);
    assert.strictEqual(guard.acceptNonce('nonce-1', 1200), true);
  });
});
