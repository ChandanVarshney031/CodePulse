import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
  Optional,
} from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { RedisService } from '../../common/redis/redis.service';
import { RedisKeys } from '../../common/redis/redis-keys';

export interface AuthorizationCodeData {
  code: string;
  userId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  scope?: string;
  expiresAt: number;
}

@Injectable()
export class OAuthPkceService {
  // RFC 7636 §4.1: 43-128 unreserved ASCII characters [A-Z] / [a-z] / [0-9] / "-" / "." / "_" / "~"
  private static readonly RFC7636_VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;
  private readonly codes = new Map<string, AuthorizationCodeData>();

  constructor(@Optional() private readonly redis?: RedisService) {}

  private isValidCodeVerifier(verifier: string): boolean {
    return (
      typeof verifier === 'string' &&
      OAuthPkceService.RFC7636_VERIFIER_RE.test(verifier)
    );
  }

  private constantTimeEquals(a: string, b: string): boolean {
    const aBuf = Buffer.from(a, 'utf8');
    const bBuf = Buffer.from(b, 'utf8');
    if (aBuf.length !== bBuf.length) {
      return false;
    }
    return timingSafeEqual(aBuf, bBuf);
  }

  purgeExpiredCodes(now = Date.now()): number {
    let purged = 0;
    for (const [code, data] of this.codes.entries()) {
      if (now > data.expiresAt) {
        this.codes.delete(code);
        purged++;
      }
    }
    return purged;
  }

  /**
   * Generates a cryptographically random RFC 7636 code verifier (43-128 chars)
   */
  generateCodeVerifier(length = 64): string {
    const validLength = Math.max(43, Math.min(128, length));
    return randomBytes(Math.ceil(validLength * 0.75))
      .toString('base64url')
      .slice(0, validLength);
  }

  /**
   * Computes the S256 code challenge: BASE64URL(SHA256(ASCII(code_verifier)))
   * Rejects 'plain' method to comply with OAuth 2.1 specifications.
   */
  generateCodeChallenge(verifier: string, method: 'S256' | 'plain' = 'S256'): string {
    if (method === 'plain') {
      throw new BadRequestException(
        "OAuth 2.1 RFC 7636 violation: 'plain' code_challenge_method is prohibited. 'S256' is mandatory.",
      );
    }
    if (!this.isValidCodeVerifier(verifier)) {
      throw new BadRequestException(
        'RFC 7636 violation: code_verifier must be 43-128 unreserved characters ([A-Za-z0-9-._~]).',
      );
    }
    return createHash('sha256').update(verifier, 'ascii').digest('base64url');
  }

  /**
   * Issues a short-lived (5-minute), single-use authorization code bound to S256 code challenge
   */
  issueAuthorizationCode(params: {
    userId: string;
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    codeChallengeMethod?: 'S256' | 'plain';
    scope?: string;
  }): string {
    const method = params.codeChallengeMethod ?? 'S256';
    if (method !== 'S256') {
      throw new BadRequestException("Only 'S256' code_challenge_method is accepted.");
    }
    if (!params.codeChallenge || params.codeChallenge.length < 40) {
      throw new BadRequestException('A valid S256 code_challenge is mandatory for PKCE.');
    }

    this.purgeExpiredCodes();

    const code = `cp_auth_${randomBytes(24).toString('base64url')}`;
    const codeData: AuthorizationCodeData = {
      code,
      userId: params.userId,
      clientId: params.clientId,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      codeChallengeMethod: 'S256',
      scope: params.scope,
      expiresAt: Date.now() + 300000, // 5 minutes TTL
    };

    this.codes.set(code, codeData);
    this.syncToRedis(code, codeData, 300);

    return code;
  }

  /**
   * Redeems authorization code with code_verifier.
   * Single-use guarantee: the authorization code is deleted immediately.
   */
  verifyAndRedeemCode(params: {
    code: string;
    codeVerifier: string;
    clientId: string;
    redirectUri: string;
  }): { userId: string; clientId: string; scope?: string } {
    const codeData = this.codes.get(params.code);
    if (!codeData) {
      throw new UnauthorizedException('Authorization code is invalid or has already been redeemed.');
    }

    // Enforce single-use immediately
    this.codes.delete(params.code);
    this.deleteFromRedis(params.code);

    if (Date.now() > codeData.expiresAt) {
      throw new UnauthorizedException('Authorization code has expired.');
    }

    if (codeData.clientId !== params.clientId) {
      throw new UnauthorizedException('Client ID mismatch on code redemption.');
    }

    if (codeData.redirectUri !== params.redirectUri) {
      throw new UnauthorizedException('Redirect URI mismatch on code redemption.');
    }

    if (!this.isValidCodeVerifier(params.codeVerifier)) {
      throw new UnauthorizedException(
        'Invalid PKCE code_verifier format: RFC 7636 requires 43-128 unreserved characters.',
      );
    }

    // Verify S256 PKCE challenge in constant time
    const expectedChallenge = createHash('sha256')
      .update(params.codeVerifier, 'ascii')
      .digest('base64url');

    if (!this.constantTimeEquals(expectedChallenge, codeData.codeChallenge)) {
      throw new UnauthorizedException(
        'PKCE Verification Failed: Computed S256 challenge does not match stored code_challenge.',
      );
    }

    return {
      userId: codeData.userId,
      clientId: codeData.clientId,
      scope: codeData.scope,
    };
  }

  private syncToRedis(code: string, data: AuthorizationCodeData, ttlSec: number): void {
    if (this.redis) {
      try {
        const client = (this.redis as unknown as { getClient?: () => { setex?: (k: string, s: number, v: string) => Promise<unknown> } }).getClient?.();
        if (client?.setex) {
          client.setex(RedisKeys.oauthPkceCode(code), ttlSec, JSON.stringify(data)).catch(() => {});
        }
      } catch {
        // non-blocking
      }
    }
  }

  private deleteFromRedis(code: string): void {
    if (this.redis) {
      try {
        const client = (this.redis as unknown as { getClient?: () => { del?: (k: string) => Promise<unknown> } }).getClient?.();
        if (client?.del) {
          client.del(RedisKeys.oauthPkceCode(code)).catch(() => {});
        }
      } catch {
        // non-blocking
      }
    }
  }
}
