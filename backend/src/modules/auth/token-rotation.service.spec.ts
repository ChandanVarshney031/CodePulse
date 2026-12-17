import { createHmac } from 'crypto';
import { TokenRotationService } from './token-rotation.service';

describe('TokenRotationService.verifyAccessToken timing-safe verification', () => {
  const secret = 'unit-test-hmac-secret-key-32-chars';
  let service: TokenRotationService;

  beforeEach(() => {
    service = new TokenRotationService();
  });

  function signJwt(
    payload: Record<string, unknown>,
    signingSecret = secret,
  ): string {
    const header = Buffer.from(
      JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    ).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = createHmac('sha256', signingSecret)
      .update(`${header}.${body}`)
      .digest('base64url');
    return `${header}.${body}.${sig}`;
  }

  it('verifies a valid HMAC-SHA256 access token', () => {
    const exp = Math.floor(Date.now() / 1000) + 300;
    const token = signJwt({ sub: 'user-1', familyId: 'fam-1', exp });
    const result = service.verifyAccessToken(token, secret);

    expect(result.valid).toBe(true);
    expect(result.payload).toMatchObject({ sub: 'user-1', familyId: 'fam-1' });
  });

  it('rejects a same-length tampered signature cleanly', () => {
    const exp = Math.floor(Date.now() / 1000) + 300;
    const token = signJwt({ sub: 'user-1', exp });
    const parts = token.split('.');
    const firstChar = parts[2].charAt(0);
    const tamperedFirstChar = firstChar === 'A' ? 'B' : 'A';
    const tamperedToken = `${parts[0]}.${parts[1]}.${tamperedFirstChar}${parts[2].slice(1)}`;

    const result = service.verifyAccessToken(tamperedToken, secret);
    expect(result.valid).toBe(false);
    expect(result.error).toBe('Invalid cryptographic signature');
  });

  it('rejects a mismatched-length signature without throwing from timingSafeEqual', () => {
    const exp = Math.floor(Date.now() / 1000) + 300;
    const token = signJwt({ sub: 'user-1', exp });
    const [header, body] = token.split('.');

    const result = service.verifyAccessToken(`${header}.${body}.short`, secret);
    expect(result.valid).toBe(false);
    expect(result.error).toBe('Invalid cryptographic signature');
  });

  it('rejects malformed or expired tokens', () => {
    expect(service.verifyAccessToken('not-a-jwt', secret)).toEqual({
      valid: false,
      error: 'Malformed JWT format',
    });

    const expiredToken = signJwt({
      sub: 'user-1',
      exp: Math.floor(Date.now() / 1000) - 10,
    });
    expect(service.verifyAccessToken(expiredToken, secret)).toEqual({
      valid: false,
      error: 'Token expired',
    });
  });

  it('fails fast in non-test environments when JWT_SECRET is missing', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevJwtSecret = process.env.JWT_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      expect(() => new TokenRotationService()).toThrow('JWT_SECRET');
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevJwtSecret === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = prevJwtSecret;
      }
    }
  });

  it('does not share a hardcoded default secret across instances in test mode', () => {
    const prevJwtSecret = process.env.JWT_SECRET;
    try {
      delete process.env.JWT_SECRET;
      const instanceA = new TokenRotationService();
      const instanceB = new TokenRotationService();
      const pair = instanceA.issueInitialTokenPair('user-1');

      expect(instanceA.verifyAccessToken(pair.accessToken).valid).toBe(true);
      expect(instanceB.verifyAccessToken(pair.accessToken).valid).toBe(false);
    } finally {
      if (prevJwtSecret === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = prevJwtSecret;
      }
    }
  });
});
