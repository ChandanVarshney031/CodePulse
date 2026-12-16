import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function parseTokenSegment(encodedSegment) {
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(encodedSegment, 'base64url').toString('utf8'));
  } catch {
    throw new Error('Malformed token header or payload');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Malformed token header or payload');
  }
  return parsed;
}

function verifyTokenSimulated(token, verifySigFn) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid token structure');

  const [encodedHeader, encodedPayload, sig] = parts;
  const header = parseTokenSegment(encodedHeader);
  const payload = parseTokenSegment(encodedPayload);

  if (header.alg !== 'ML-DSA-65') {
    throw new Error(`Unsupported token algorithm: ${header.alg}`);
  }

  // Signature verification MUST run before exp inspection
  if (!verifySigFn(`${encodedHeader}.${encodedPayload}`, sig)) {
    throw new Error('Signature verification failed');
  }

  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    throw new Error('Token is missing a valid expiration claim');
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp < now) {
    throw new Error('Token has expired');
  }

  return payload;
}

describe('PostQuantumJwtService Hardening (Issue #7778)', () => {
  it('rejects null or array JSON segments with controlled error instead of TypeError', () => {
    const nullSeg = Buffer.from('null').toString('base64url');
    const arrSeg = Buffer.from('[]').toString('base64url');
    const objSeg = Buffer.from(JSON.stringify({ alg: 'ML-DSA-65' })).toString('base64url');

    assert.throws(() => verifyTokenSimulated(`${nullSeg}.${objSeg}.sig`, () => true), /Malformed token/);
    assert.throws(() => verifyTokenSimulated(`${arrSeg}.${objSeg}.sig`, () => true), /Malformed token/);
    assert.throws(() => verifyTokenSimulated(`${objSeg}.${nullSeg}.sig`, () => true), /Malformed token/);
  });

  it('verifies signature BEFORE checking exp claim', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'ML-DSA-65' })).toString('base64url');
    const expired = Buffer.from(JSON.stringify({ sub: 'u1', exp: 1 })).toString('base64url');

    assert.throws(
      () => verifyTokenSimulated(`${header}.${expired}.bad-sig`, () => false),
      /Signature verification failed/,
    );
  });

  it('rejects non-numeric or missing exp even when signature is valid', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'ML-DSA-65' })).toString('base64url');
    const strExp = Buffer.from(JSON.stringify({ sub: 'u1', exp: '9999999999' })).toString('base64url');
    const noExp = Buffer.from(JSON.stringify({ sub: 'u1' })).toString('base64url');

    assert.throws(
      () => verifyTokenSimulated(`${header}.${strExp}.good-sig`, () => true),
      /missing a valid expiration claim/,
    );
    assert.throws(
      () => verifyTokenSimulated(`${header}.${noExp}.good-sig`, () => true),
      /missing a valid expiration claim/,
    );
  });
});
