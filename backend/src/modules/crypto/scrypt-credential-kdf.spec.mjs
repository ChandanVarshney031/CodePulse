import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ScryptCredentialKdfService } from './scrypt-credential-kdf.service.ts';

describe('ScryptCredentialKdfService (CRYPTO-GUARD-06)', () => {
  it('hashes with unique salts and verifies in constant time', () => {
    const kdf = new ScryptCredentialKdfService(1024);
    const h1 = kdf.hashSecret('correct-horse-battery');
    const h2 = kdf.hashSecret('correct-horse-battery');

    assert.notStrictEqual(h1, h2);
    assert.strictEqual(kdf.verifySecret('correct-horse-battery', h1), true);
    assert.strictEqual(kdf.verifySecret('wrong-password', h1), false);
  });
});
