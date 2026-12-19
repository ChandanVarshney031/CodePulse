import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HkdfKeyDerivationService } from './hkdf-key-derivation.service.ts';

describe('HkdfKeyDerivationService (CRYPTO-GUARD-01)', () => {
  it('derives deterministic tenant-scoped keys and rotates versions cleanly', () => {
    const svc = new HkdfKeyDerivationService();
    const master = Buffer.from('0123456789abcdef0123456789abcdef', 'utf8');

    const k1 = svc.deriveSubkey(master, 'org-1', 'webhooks');
    const k1Repeat = svc.deriveSubkey(master, 'org-1', 'webhooks');
    const kOther = svc.deriveSubkey(master, 'org-2', 'webhooks');

    assert.strictEqual(k1.derivedHex, k1Repeat.derivedHex);
    assert.notStrictEqual(k1.derivedHex, kOther.derivedHex);

    const v2 = svc.rotateScope('org-1', 'webhooks');
    assert.strictEqual(v2, 2);
    const k2 = svc.deriveSubkey(master, 'org-1', 'webhooks');
    assert.notStrictEqual(k1.derivedHex, k2.derivedHex);
  });
});
