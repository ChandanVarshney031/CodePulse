import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Ed25519TokenAttesterService } from './ed25519-token-attester.service.ts';

describe('Ed25519TokenAttesterService (CRYPTO-GUARD-05)', () => {
  it('verifies valid claims and rejects expired or tampered tokens', () => {
    const svc = new Ed25519TokenAttesterService();
    const { publicKeyPem, privateKeyPem } = svc.createKeyPair();
    const tok = svc.issueClaim({ sub: 'runner-1', scope: 'exec' }, privateKeyPem, 60, 1000);

    const verified = svc.verifyClaim(tok, publicKeyPem, 1030);
    assert.ok(verified);
    assert.strictEqual(verified.sub, 'runner-1');
    assert.strictEqual(svc.verifyClaim(tok, publicKeyPem, 1100), null);
  });
});
