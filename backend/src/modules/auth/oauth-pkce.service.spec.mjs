import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const RFC7636_VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;

class OAuthPkceTester {
  constructor() {
    this.codes = new Map();
  }

  isValidCodeVerifier(verifier) {
    return typeof verifier === 'string' && RFC7636_VERIFIER_RE.test(verifier);
  }

  constantTimeEquals(a, b) {
    const aBuf = Buffer.from(a, 'utf8');
    const bBuf = Buffer.from(b, 'utf8');
    if (aBuf.length !== bBuf.length) return false;
    return timingSafeEqual(aBuf, bBuf);
  }

  purgeExpiredCodes(now = Date.now()) {
    let purged = 0;
    for (const [code, data] of this.codes.entries()) {
      if (now > data.expiresAt) {
        this.codes.delete(code);
        purged++;
      }
    }
    return purged;
  }

  generateCodeChallenge(verifier, method = 'S256') {
    if (method === 'plain') throw new Error('plain prohibited');
    if (!this.isValidCodeVerifier(verifier)) throw new Error('RFC 7636 violation');
    return createHash('sha256').update(verifier, 'ascii').digest('base64url');
  }

  issueAuthorizationCode(params) {
    this.purgeExpiredCodes();
    const code = `cp_auth_${randomBytes(24).toString('base64url')}`;
    this.codes.set(code, { ...params, expiresAt: Date.now() + 300_000 });
    return code;
  }

  verifyAndRedeemCode(params) {
    const codeData = this.codes.get(params.code);
    if (!codeData) throw new Error('Invalid code');
    this.codes.delete(params.code);
    if (Date.now() > codeData.expiresAt) throw new Error('Expired');
    if (!this.isValidCodeVerifier(params.codeVerifier)) {
      throw new Error('Invalid PKCE code_verifier format');
    }
    const expected = createHash('sha256').update(params.codeVerifier, 'ascii').digest('base64url');
    if (!this.constantTimeEquals(expected, codeData.codeChallenge)) {
      throw new Error('PKCE Verification Failed');
    }
    return { userId: codeData.userId };
  }
}

describe('OAuthPkceService RFC 7636 & Pruning Hardening', () => {
  it('validates RFC 7636 verifier length/charset and redeems valid S256 codes', () => {
    const svc = new OAuthPkceTester();
    assert.throws(() => svc.generateCodeChallenge('short'), /RFC 7636 violation/);
    assert.throws(() => svc.generateCodeChallenge('a'.repeat(129)), /RFC 7636 violation/);

    const verifier = 'a'.repeat(64);
    const challenge = svc.generateCodeChallenge(verifier);
    const code = svc.issueAuthorizationCode({ userId: 'u1', codeChallenge: challenge });

    assert.throws(
      () => svc.verifyAndRedeemCode({ code, codeVerifier: 'short' }),
      /Invalid PKCE code_verifier/,
    );

    const code2 = svc.issueAuthorizationCode({ userId: 'u1', codeChallenge: challenge });
    const res = svc.verifyAndRedeemCode({ code: code2, codeVerifier: verifier });
    assert.equal(res.userId, 'u1');
  });

  it('purges expired unredeemed authorization codes', () => {
    const svc = new OAuthPkceTester();
    const challenge = svc.generateCodeChallenge('b'.repeat(64));
    svc.issueAuthorizationCode({ userId: 'u-leak', codeChallenge: challenge });
    assert.equal(svc.codes.size, 1);

    const purged = svc.purgeExpiredCodes(Date.now() + 301_000);
    assert.equal(purged, 1);
    assert.equal(svc.codes.size, 0);
  });
});
