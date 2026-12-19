import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PkcsKeyFingerprintService } from './pkcs-key-fingerprint.service.ts';

describe('PkcsKeyFingerprintService (CRYPTO-GUARD-09)', () => {
  it('validates pinned SPKI buffers and rejects unpinned keys', () => {
    const svc = new PkcsKeyFingerprintService();
    const der = Buffer.from('mock-spki-der-payload', 'utf8');
    const pin = svc.computePin(der);
    svc.addPin(pin);

    assert.strictEqual(svc.isPinned(der), true);
    assert.strictEqual(svc.isPinned(Buffer.from('rogue-key', 'utf8')), false);
  });
});
