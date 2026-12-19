import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ShamirSecretSplitterService } from './shamir-secret-splitter.service.ts';

describe('ShamirSecretSplitterService (CRYPTO-GUARD-04)', () => {
  it('reconstructs secret from any K-of-N shares over GF(256)', () => {
    const svc = new ShamirSecretSplitterService();
    const secret = Buffer.from('codepulse-root-key-2026', 'utf8');
    const shares = svc.split(secret, 5, 3);

    const recovered = svc.reconstruct([shares[0], shares[2], shares[4]]);
    assert.strictEqual(recovered.toString('utf8'), 'codepulse-root-key-2026');
  });
});
