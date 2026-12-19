import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { AesGcmEnvelopeSealService } from './aes-gcm-envelope-seal.service.ts';

describe('AesGcmEnvelopeSealService [CRYPTO-GUARD-02]', () => {
  const service = new AesGcmEnvelopeSealService();

  it('seals and unseals plaintext with per-record DEK wrapping and AAD', () => {
    const kek = randomBytes(32);
    const aad = 'tenant:42';
    const envelope = service.seal('secret-token-value', kek, 'kek-v1', aad);

    assert.equal(envelope.algorithm, 'aes-256-gcm');
    assert.equal(envelope.keyId, 'kek-v1');
    assert.notEqual(envelope.ciphertext, Buffer.from('secret-token-value').toString('base64'));

    const decrypted = service.unseal(envelope, kek, aad);
    assert.equal(decrypted.toString('utf8'), 'secret-token-value');
  });

  it('rejects tampered ciphertext, wrong KEK, or mismatched AAD', () => {
    const kek = randomBytes(32);
    const wrongKek = randomBytes(32);
    const envelope = service.seal('confidential', kek, 'kek-v1', 'aad-1');

    assert.throws(() => service.unseal(envelope, wrongKek, 'aad-1'));
    assert.throws(() => service.unseal(envelope, kek, 'aad-2'));

    const tampered = {
      ...envelope,
      ciphertext: Buffer.from('tampered').toString('base64'),
    };
    assert.throws(() => service.unseal(tampered, kek, 'aad-1'));
  });

  it('rejects invalid KEK lengths', () => {
    assert.throws(() => service.seal('data', randomBytes(16), 'kek-v1'), RangeError);
  });
});
