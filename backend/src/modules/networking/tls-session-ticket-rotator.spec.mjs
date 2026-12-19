import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TlsSessionTicketRotatorService } from './tls-session-ticket-rotator.service.ts';

describe('TlsSessionTicketRotatorService (NET-MESH-05)', () => {
  it('retains bounded prior keys for decryption while encrypting with newest key', () => {
    const rotator = new TlsSessionTicketRotatorService(2);
    const k1 = rotator.rotateKey(100);
    const k2 = rotator.rotateKey(200);
    const k3 = rotator.rotateKey(300);

    assert.strictEqual(rotator.getEncryptKey()?.keyId, k3.keyId);
    assert.ok(rotator.findDecryptKey(k2.keyId));
    assert.strictEqual(rotator.findDecryptKey(k1.keyId), null);
  });
});
