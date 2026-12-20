import {
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { parseCookieHeader } from '../../common/security/csrf.util';
import { RedisService } from '../../common/redis/redis.service';
import { RedisKeys } from '../../common/redis/redis-keys';

export const GITHUB_OAUTH_STATE_COOKIE = 'github_oauth_state';
export const GITHUB_OAUTH_STATE_HOST_COOKIE = '__Host-github_oauth_state';
export const DEFAULT_GITHUB_OAUTH_STATE_TTL_MS = 5 * 60 * 1000;
const DEV_FALLBACK_STATE_SECRET = 'dev-only-github-oauth-state-secret';

export interface IssuedGithubOAuthState {
  state: string;
  cookieValue: string;
  expiresAt: number;
  ttlMs: number;
}

interface SignedStateCookiePayload {
  stateHash: string;
  exp: number;
}

@Injectable()
export class GithubOAuthStateService {
  private readonly pendingStates = new Map<string, number>();

  constructor(
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private getConfig(key: string): string | undefined {
    const fromService = this.configService?.get<string>(key);
    return fromService !== undefined ? fromService : process.env[key];
  }

  private resolveSecret(): string {
    const configured =
      this.getConfig('GITHUB_OAUTH_STATE_SECRET') ||
      this.getConfig('JWT_SECRET');
    if (configured && configured.trim().length > 0) {
      return configured.trim();
    }
    if (this.getConfig('NODE_ENV') === 'production') {
      throw new Error(
        'GITHUB_OAUTH_STATE_SECRET or JWT_SECRET must be configured in production.',
      );
    }
    return DEV_FALLBACK_STATE_SECRET;
  }

  private resolveTtlMs(overrideTtlMs?: number): number {
    if (
      typeof overrideTtlMs === 'number' &&
      Number.isFinite(overrideTtlMs) &&
      overrideTtlMs > 0
    ) {
      return Math.floor(overrideTtlMs);
    }
    const configured = Number(this.getConfig('GITHUB_OAUTH_STATE_TTL_MS'));
    if (Number.isFinite(configured) && configured > 0) {
      return Math.floor(configured);
    }
    return DEFAULT_GITHUB_OAUTH_STATE_TTL_MS;
  }

  private hashState(state: string): string {
    return createHash('sha256').update(state, 'utf8').digest('base64url');
  }

  private constantTimeEquals(a: string, b: string): boolean {
    const aBuf = Buffer.from(a, 'utf8');
    const bBuf = Buffer.from(b, 'utf8');
    if (aBuf.length !== bBuf.length) {
      return false;
    }
    return timingSafeEqual(aBuf, bBuf);
  }

  private signCookiePayload(payload: SignedStateCookiePayload): string {
    const secret = this.resolveSecret();
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const sig = createHmac('sha256', secret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyCookiePayload(cookieValue: string): SignedStateCookiePayload {
    const parts = cookieValue.trim().split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new UnauthorizedException(
        'Invalid GitHub OAuth state cookie format.',
      );
    }

    const [encoded, providedSig] = parts;
    const expectedSig = createHmac('sha256', this.resolveSecret())
      .update(encoded)
      .digest('base64url');

    if (!this.constantTimeEquals(providedSig, expectedSig)) {
      throw new UnauthorizedException(
        'Invalid GitHub OAuth state cookie signature.',
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      );
    } catch {
      throw new UnauthorizedException(
        'Invalid GitHub OAuth state cookie payload.',
      );
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new UnauthorizedException(
        'Invalid GitHub OAuth state cookie payload.',
      );
    }

    const record = parsed as Record<string, unknown>;
    if (
      typeof record.stateHash !== 'string' ||
      !record.stateHash ||
      typeof record.exp !== 'number' ||
      !Number.isFinite(record.exp)
    ) {
      throw new UnauthorizedException(
        'Invalid GitHub OAuth state cookie payload.',
      );
    }

    return {
      stateHash: record.stateHash,
      exp: record.exp,
    };
  }

  /**
   * Removes expired in-memory pending states to bound memory usage.
   */
  purgeExpiredStates(now = Date.now()): number {
    let purged = 0;
    for (const [hash, expiresAt] of this.pendingStates.entries()) {
      if (now > expiresAt) {
        this.pendingStates.delete(hash);
        purged++;
      }
    }
    return purged;
  }

  /**
   * Generates a cryptographically random state per login attempt, signs a cookie binding
   * payload, and stores the state hash for single-use verification.
   */
  async issueState(options?: {
    now?: number;
    ttlMs?: number;
  }): Promise<IssuedGithubOAuthState> {
    const now = options?.now ?? Date.now();
    const ttlMs = this.resolveTtlMs(options?.ttlMs);
    const expiresAt = now + ttlMs;

    this.purgeExpiredStates(now);

    const state = randomBytes(32).toString('base64url');
    const stateHash = this.hashState(state);
    const cookieValue = this.signCookiePayload({ stateHash, exp: expiresAt });

    this.pendingStates.set(stateHash, expiresAt);

    if (this.redisService) {
      const ttlSeconds = Math.max(1, Math.ceil(ttlMs / 1000));
      await this.redisService.set(
        RedisKeys.oauthGithubState(stateHash),
        String(expiresAt),
        ttlSeconds,
      );
    }

    return { state, cookieValue, expiresAt, ttlMs };
  }

  /**
   * Builds the GitHub OAuth authorization URL including the per-attempt state parameter.
   */
  buildAuthorizeUrl(
    clientId: string,
    state: string,
    options?: { redirectUri?: string; scope?: string },
  ): string {
    const params = new URLSearchParams({
      client_id: clientId,
      state,
      scope: options?.scope || 'read:user user:email',
    });
    if (options?.redirectUri) {
      params.set('redirect_uri', options.redirectUri);
    }
    return `https://github.com/login/oauth/authorize?${params.toString()}`;
  }

  /**
   * Verifies that the callback state matches the signed browser session cookie, has not expired,
   * and has not already been redeemed. Consumes the state atomically on valid presentation.
   */
  async verifyAndConsumeState(params: {
    state?: string | null;
    cookieValue?: string | null;
    now?: number;
  }): Promise<{ valid: true }> {
    const now = params.now ?? Date.now();
    this.purgeExpiredStates(now);

    const state = typeof params.state === 'string' ? params.state.trim() : '';
    if (!state) {
      throw new UnauthorizedException('Missing GitHub OAuth state parameter.');
    }

    const cookieValue =
      typeof params.cookieValue === 'string' ? params.cookieValue.trim() : '';
    if (!cookieValue) {
      throw new UnauthorizedException(
        'Missing GitHub OAuth state cookie. Please restart sign-in.',
      );
    }

    const cookiePayload = this.verifyCookiePayload(cookieValue);
    if (now > cookiePayload.exp) {
      throw new UnauthorizedException(
        'GitHub OAuth state has expired. Please restart sign-in.',
      );
    }

    const providedHash = this.hashState(state);
    if (!this.constantTimeEquals(providedHash, cookiePayload.stateHash)) {
      throw new UnauthorizedException(
        'GitHub OAuth state mismatch. Possible login CSRF detected.',
      );
    }

    if (this.redisService) {
      const redisKey = RedisKeys.oauthGithubState(providedHash);
      const rawExp = await this.redisService.get(redisKey);
      const deleted = await this.redisService.del(redisKey);
      this.pendingStates.delete(providedHash);

      if (deleted !== 1 || !rawExp) {
        throw new UnauthorizedException(
          'GitHub OAuth state has already been used or is invalid.',
        );
      }

      if (now > Number(rawExp)) {
        throw new UnauthorizedException(
          'GitHub OAuth state has expired. Please restart sign-in.',
        );
      }
      return { valid: true };
    }

    const storedExp = this.pendingStates.get(providedHash);
    if (storedExp === undefined) {
      throw new UnauthorizedException(
        'GitHub OAuth state has already been used or is invalid.',
      );
    }

    // Single-use enforcement: delete immediately before any further checks
    this.pendingStates.delete(providedHash);

    if (now > storedExp) {
      throw new UnauthorizedException(
        'GitHub OAuth state has expired. Please restart sign-in.',
      );
    }

    return { valid: true };
  }

  /**
   * Extracts the bound GitHub OAuth state cookie from parsed cookies or raw Cookie header.
   */
  extractStateCookie(req?: Partial<Request> | null): string | null {
    if (!req) return null;
    const cookiesObj = (req as { cookies?: Record<string, string> }).cookies;
    if (cookiesObj && typeof cookiesObj === 'object') {
      if (cookiesObj[GITHUB_OAUTH_STATE_HOST_COOKIE]) {
        return cookiesObj[GITHUB_OAUTH_STATE_HOST_COOKIE];
      }
      if (cookiesObj[GITHUB_OAUTH_STATE_COOKIE]) {
        return cookiesObj[GITHUB_OAUTH_STATE_COOKIE];
      }
    }

    const rawHeader = req.headers?.cookie;
    if (typeof rawHeader === 'string' && rawHeader.length > 0) {
      const parsed = parseCookieHeader(rawHeader);
      if (parsed[GITHUB_OAUTH_STATE_HOST_COOKIE]) {
        return parsed[GITHUB_OAUTH_STATE_HOST_COOKIE];
      }
      if (parsed[GITHUB_OAUTH_STATE_COOKIE]) {
        return parsed[GITHUB_OAUTH_STATE_COOKIE];
      }
    }
    return null;
  }

  private isSecureRequest(req?: Partial<Request>): boolean {
    return Boolean(
      req?.secure ||
        req?.headers?.['x-forwarded-proto'] === 'https' ||
        this.getConfig('NODE_ENV') === 'production',
    );
  }

  /**
   * Binds the signed state payload to a short-lived HttpOnly SameSite=Lax browser cookie.
   */
  attachStateCookie(
    req: Partial<Request>,
    res: Partial<Response>,
    cookieValue: string,
    ttlMs: number,
  ): void {
    if (!res || typeof res.cookie !== 'function') return;
    const secure = this.isSecureRequest(req);
    const options = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure,
      path: '/',
      maxAge: ttlMs,
    };

    if (secure) {
      res.cookie(GITHUB_OAUTH_STATE_HOST_COOKIE, cookieValue, {
        ...options,
        secure: true,
      });
    }
    res.cookie(GITHUB_OAUTH_STATE_COOKIE, cookieValue, options);
  }

  /**
   * Clears the GitHub OAuth state cookies once the callback has been processed.
   */
  clearStateCookie(req: Partial<Request>, res: Partial<Response>): void {
    if (!res || typeof res.clearCookie !== 'function') return;
    const secure = this.isSecureRequest(req);
    const options = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure,
      path: '/',
    };
    res.clearCookie(GITHUB_OAUTH_STATE_HOST_COOKIE, { ...options, secure: true });
    res.clearCookie(GITHUB_OAUTH_STATE_COOKIE, options);
  }
}
