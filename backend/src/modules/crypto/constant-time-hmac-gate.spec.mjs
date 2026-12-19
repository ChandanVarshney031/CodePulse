import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConstantTimeHmacGateService } from './constant-time-hmac-gate.service.ts';

<<<<<<< HEAD
describe('ConstantTimeHmacGateService (CRYPTO-GUARD-03)', () => {
  it('validates fresh signatures and rejects stale or tampered ones', () => {
    const gate = new ConstantTimeHmacGateService(60);
    const sig = gate.sign('{"event":"push"}', 'whsec_test', 1000);
    assert.strictEqual(gate.verify('{"event":"push"}', 'whsec_test', sig, 1000, 1020), true);
    assert.strictEqual(gate.verify('{"event":"push"}', 'whsec_test', sig, 1000, 1200), false);
    assert.strictEqual(gate.verify('{"event":"evil"}', 'whsec_test', sig, 1000, 1020), false);
=======
describe('ConstantTimeHmacGateService [CRYPTO-GUARD-03]', () => {
  const secret = 'whsec_test_super_secret_key';

  it('signs and verifies a valid webhook payload within the replay window', () => {
    const gate = new ConstantTimeHmacGateService({ replayWindowMs: 60_000 });
    const now = 1_700_000_000_000;
    const payload = JSON.stringify({ event: 'push', repo: 'CodePulse' });
    const signature = gate.sign(payload, now, secret);

    const result = gate.verify(payload, signature, now, secret, now + 5_000);
    assert.deepEqual(result, { valid: true });
  });

  it('rejects tampered payloads and malformed signature formats', () => {
    const gate = new ConstantTimeHmacGateService({ preventReplayCache: false });
    const now = 1_700_000_000_000;
    const signature = gate.sign('original-body', now, secret);

    assert.deepEqual(gate.verify('tampered-body', signature, now, secret, now), {
      valid: false,
      reason: 'signature_mismatch',
    });
    assert.deepEqual(gate.verify('original-body', 'sha256=not-hex', now, secret, now), {
      valid: false,
      reason: 'invalid_signature_format',
    });
    assert.deepEqual(gate.verify('original-body', signature, now, '', now), {
      valid: false,
      reason: 'missing_secret',
    });
  });

  it('rejects expired timestamps and duplicate replays within the window', () => {
    const gate = new ConstantTimeHmacGateService({ replayWindowMs: 30_000 });
    const ts = 1_700_000_000_000;
    const payload = 'event-data';
    const signature = gate.sign(payload, ts, secret);

    assert.deepEqual(gate.verify(payload, signature, ts, secret, ts + 30_001), {
      valid: false,
      reason: 'replay_window_expired',
    });

    assert.deepEqual(gate.verify(payload, signature, ts, secret, ts + 1_000), {
      valid: true,
    });
    assert.deepEqual(gate.verify(payload, signature, ts, secret, ts + 2_000), {
      valid: false,
      reason: 'replay_detected',
    });
>>>>>>> origin/main
  });
});
