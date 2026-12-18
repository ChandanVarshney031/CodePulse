import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { AesGcmEnvelopeSealService } from './aes-gcm-envelope-seal.service.ts';

describe('AesGcmEnvelopeSealService (CRYPTO-GUARD-02)', () => {
  it('seals and unseals payloads while rejecting tampered ciphertext', () => {
    const svc = new AesGcmEnvelopeSealService();
    const kek = randomBytes(32);
    const env = svc.seal('secret-api-token-123', kek);
    assert.strictEqual(svc.unseal(env, kek), 'secret-api-token-123');

    const tampered = { ...env, ciphertextHex: 'ff' + env.ciphertextHex.slice(2) };
    assert.throws(() => svc.unseal(tampered, kek));
  });
});
