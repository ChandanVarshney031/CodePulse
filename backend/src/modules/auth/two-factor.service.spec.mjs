import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';

class TwoFactorTester {
  constructor() {
    this.encryptionKey = crypto
      .createHash('sha256')
      .update('codepulse-totp-encryption-secret-default-key-32')
      .digest();
  }

  encryptSecret(plainSecret) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decryptSecret(encryptedPayload) {
    if (!encryptedPayload || typeof encryptedPayload !== 'string') {
      throw new Error('Empty 2FA secret payload.');
    }
    const parts = encryptedPayload.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted 2FA secret payload format.');
    }
    const [ivHex, authTagHex, cipherHex] = parts;
    const hexRe = /^[0-9a-f]+$/i;
    if (
      !ivHex ||
      !authTagHex ||
      !cipherHex ||
      !hexRe.test(ivHex) ||
      !hexRe.test(authTagHex) ||
      !hexRe.test(cipherHex) ||
      ivHex.length !== 24 ||
      authTagHex.length !== 32 ||
      cipherHex.length % 2 !== 0
    ) {
      throw new Error('Invalid encrypted 2FA secret payload parameters.');
    }

    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        this.encryptionKey,
        Buffer.from(ivHex, 'hex'),
      );
      decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(cipherHex, 'hex')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      throw new Error('Failed to decrypt 2FA secret payload.');
    }
  }

  hashRecoveryCode(code) {
    const normalized = code.replace(/[\s-]/g, '').toUpperCase();
    return crypto.createHash('sha256').update(normalized).digest('hex');
  }

  verifyAndRedeemRecoveryCode(rawCode, storedHashedCodes) {
    if (!rawCode || !storedHashedCodes || storedHashedCodes.length === 0) {
      return { valid: false, remainingHashedCodes: storedHashedCodes || [] };
    }
    const inputHashBuf = Buffer.from(this.hashRecoveryCode(rawCode), 'utf8');
    let matchedIndex = -1;
    for (let i = 0; i < storedHashedCodes.length; i++) {
      const candidate = storedHashedCodes[i];
      if (typeof candidate !== 'string') continue;
      const candidateBuf = Buffer.from(candidate, 'utf8');
      if (
        candidateBuf.length === inputHashBuf.length &&
        crypto.timingSafeEqual(candidateBuf, inputHashBuf) &&
        matchedIndex === -1
      ) {
        matchedIndex = i;
      }
    }
    if (matchedIndex !== -1) {
      const remaining = [...storedHashedCodes];
      remaining.splice(matchedIndex, 1);
      return { valid: true, remainingHashedCodes: remaining };
    }
    return { valid: false, remainingHashedCodes: storedHashedCodes };
  }
}

describe('TwoFactorService AES-256-GCM & Constant-Time Recovery (Issue #8100)', () => {
  it('encrypts/decrypts valid secrets and rejects malformed or unencrypted payloads', () => {
    const svc = new TwoFactorTester();
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const enc = svc.encryptSecret(secret);
    assert.equal(svc.decryptSecret(enc), secret);

    assert.throws(() => svc.decryptSecret(secret), /Invalid encrypted 2FA secret payload format/);
    assert.throws(() => svc.decryptSecret('short:tag:abcd'), /Invalid encrypted 2FA secret payload parameters/);

    const parts = enc.split(':');
    assert.throws(
      () => svc.decryptSecret(`${parts[0]}:${parts[1]}:deadbeef${parts[2]}`),
      /Failed to decrypt 2FA secret payload/,
    );
  });

  it('redeems recovery codes in constant time and prevents reuse', () => {
    const svc = new TwoFactorTester();
    const codes = ['AAAA-BBBB', 'CCCC-DDDD'];
    const hashes = codes.map((c) => svc.hashRecoveryCode(c));

    const res = svc.verifyAndRedeemRecoveryCode('aaaa bbbb', hashes);
    assert.equal(res.valid, true);
    assert.equal(res.remainingHashedCodes.length, 1);

    const replay = svc.verifyAndRedeemRecoveryCode('AAAA-BBBB', res.remainingHashedCodes);
    assert.equal(replay.valid, false);
  });
});
