import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConstantTimeHmacGateService } from './constant-time-hmac-gate.service.ts';

describe('ConstantTimeHmacGateService (CRYPTO-GUARD-03)', () => {
  it('validates fresh signatures and rejects stale or tampered ones', () => {
    const gate = new ConstantTimeHmacGateService(60);
    const sig = gate.sign('{"event":"push"}', 'whsec_test', 1000);
    assert.strictEqual(gate.verify('{"event":"push"}', 'whsec_test', sig, 1000, 1020), true);
    assert.strictEqual(gate.verify('{"event":"push"}', 'whsec_test', sig, 1000, 1200), false);
    assert.strictEqual(gate.verify('{"event":"evil"}', 'whsec_test', sig, 1000, 1020), false);
  });
});
