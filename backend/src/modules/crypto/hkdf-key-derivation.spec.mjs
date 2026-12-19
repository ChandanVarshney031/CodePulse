import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HkdfKeyDerivationService } from './hkdf-key-derivation.service.ts';

describe('HkdfKeyDerivationService [CRYPTO-GUARD-01]', () => {
  const master = Buffer.from('0123456789abcdef0123456789abcdef', 'utf8');
  const salt = Buffer.from('codepulse-salt-v1', 'utf8');

  it('derives deterministic 32-byte keys isolated by purpose and epoch', () => {
    const svc = new HkdfKeyDerivationService({ rotationIntervalMs: 10_000, graceWindowMs: 2_000 });
    const k1a = svc.deriveKey(master, salt, 'session-jwt', 1);
    const k1b = svc.deriveKey(master, salt, 'session-jwt', 1);
    const k2 = svc.deriveKey(master, salt, 'webhook-hmac', 1);
    const kEpoch2 = svc.deriveKey(master, salt, 'session-jwt', 2);

    assert.equal(k1a.keyMaterial.length, 32);
    assert.deepEqual(k1a.keyMaterial, k1b.keyMaterial);
    assert.notDeepEqual(k1a.keyMaterial, k2.keyMaterial);
    assert.notDeepEqual(k1a.keyMaterial, kEpoch2.keyMaterial);
    assert.equal(k1a.keyId, 'session-jwt-v1');
  });

  it('returns previous key only while within the rotation grace window', () => {
    const svc = new HkdfKeyDerivationService({ rotationIntervalMs: 10_000, graceWindowMs: 2_000 });
    const withinGrace = svc.getActiveAndPreviousKeys(master, salt, 'dek-wrap', 11_500);
    assert.equal(withinGrace.current.epoch, 1);
    assert.equal(withinGrace.previous?.epoch, 0);

    const pastGrace = svc.getActiveAndPreviousKeys(master, salt, 'dek-wrap', 12_001);
    assert.equal(pastGrace.current.epoch, 1);
    assert.equal(pastGrace.previous, null);
  });

  it('rejects invalid options and empty secrets', () => {
    assert.throws(() => new HkdfKeyDerivationService({ keyLengthBytes: 8 }), RangeError);
    const svc = new HkdfKeyDerivationService();
    assert.throws(() => svc.deriveKey('', salt, 'jwt', 0));
    assert.throws(() => svc.deriveKey(master, salt, 'jwt', -1), RangeError);
  });
});
