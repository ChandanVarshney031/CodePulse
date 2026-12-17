import type { CookieOptions, Request, Response } from 'express';
import { parseCookieHeader } from '../../common/security/csrf.util';
import type { AuthResponseDto } from './dto/auth.dto';

export const ACCESS_TOKEN_COOKIE = 'access_token';
export const ACCESS_TOKEN_HOST_COOKIE = '__Host-access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';
export const REFRESH_TOKEN_HOST_COOKIE = '__Host-refresh_token';

export const DEFAULT_ACCESS_COOKIE_MAX_AGE_MS = 15 * 60 * 1000;
export const DEFAULT_REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function isSecureAuthRequest(req?: Partial<Request>): boolean {
  return Boolean(
    req?.secure ||
      req?.headers?.['x-forwarded-proto'] === 'https' ||
      process.env.NODE_ENV === 'production',
  );
}

function buildAuthCookieOptions(
  secure: boolean,
  maxAge?: number,
): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    ...(typeof maxAge === 'number' ? { maxAge } : {}),
  };
}

/**
 * Sets httpOnly, Secure (over HTTPS/production), SameSite=Lax access and refresh cookies.
 */
export function setAuthCookies(
  req: Partial<Request>,
  res: Partial<Response>,
  tokens: {
    accessToken?: string;
    refreshToken?: string;
    expiresIn?: number;
  },
): void {
  if (!res || typeof res.cookie !== 'function') {
    return;
  }

  const secure = isSecureAuthRequest(req);
  const accessMaxAge =
    typeof tokens.expiresIn === 'number' && tokens.expiresIn > 0
      ? tokens.expiresIn * 1000
      : DEFAULT_ACCESS_COOKIE_MAX_AGE_MS;

  if (tokens.accessToken) {
    const accessOptions = buildAuthCookieOptions(secure, accessMaxAge);
    if (secure) {
      res.cookie(ACCESS_TOKEN_HOST_COOKIE, tokens.accessToken, {
        ...accessOptions,
        secure: true,
      });
    }
    res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, accessOptions);
  }

  if (tokens.refreshToken) {
    const refreshOptions = buildAuthCookieOptions(
      secure,
      DEFAULT_REFRESH_COOKIE_MAX_AGE_MS,
    );
    if (secure) {
      res.cookie(REFRESH_TOKEN_HOST_COOKIE, tokens.refreshToken, {
        ...refreshOptions,
        secure: true,
      });
    }
    res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, refreshOptions);
  }
}

/**
 * Clears all httpOnly auth cookies on logout or session termination.
 */
export function clearAuthCookies(
  req: Partial<Request>,
  res: Partial<Response>,
): void {
  if (!res || typeof res.clearCookie !== 'function') {
    return;
  }

  const secure = isSecureAuthRequest(req);
  const standardOpts = buildAuthCookieOptions(secure);
  const hostOpts = buildAuthCookieOptions(true);

  res.clearCookie(ACCESS_TOKEN_HOST_COOKIE, hostOpts);
  res.clearCookie(ACCESS_TOKEN_COOKIE, standardOpts);
  res.clearCookie(REFRESH_TOKEN_HOST_COOKIE, hostOpts);
  res.clearCookie(REFRESH_TOKEN_COOKIE, standardOpts);
}

/**
 * Extracts access or refresh JWT from request cookies (preferring __Host- prefixed cookies).
 */
export function extractAuthCookie(
  req: Partial<Request> | undefined | null,
  kind: 'access' | 'refresh',
): string | null {
  if (!req) return null;

  const hostName =
    kind === 'access' ? ACCESS_TOKEN_HOST_COOKIE : REFRESH_TOKEN_HOST_COOKIE;
  const plainName =
    kind === 'access' ? ACCESS_TOKEN_COOKIE : REFRESH_TOKEN_COOKIE;

  const cookiesObj = (req as { cookies?: Record<string, string> }).cookies;
  if (cookiesObj && typeof cookiesObj === 'object') {
    if (cookiesObj[hostName]) return cookiesObj[hostName];
    if (cookiesObj[plainName]) return cookiesObj[plainName];
  }

  const rawCookie = req.headers?.cookie;
  if (typeof rawCookie === 'string' && rawCookie.length > 0) {
    const parsed = parseCookieHeader(rawCookie);
    if (parsed[hostName]) return parsed[hostName];
    if (parsed[plainName]) return parsed[plainName];
  }

  return null;
}

/**
 * Returns true if the request carries any httpOnly auth cookie.
 */
export function hasAnyAuthCookie(
  req: Partial<Request> | undefined | null,
): boolean {
  return Boolean(
    extractAuthCookie(req, 'access') || extractAuthCookie(req, 'refresh'),
  );
}

/**
 * Strips raw accessToken/refreshToken fields from browser HTTP responses once stored in httpOnly cookies.
 */
export function sanitizeAuthResponse(
  response: AuthResponseDto,
): AuthResponseDto & { authenticated?: boolean } {
  if (response.is2faRequired) {
    return {
      is2faRequired: true,
      twoFactorToken: response.twoFactorToken,
      expiresIn: response.expiresIn,
      user: response.user,
    };
  }

  return {
    authenticated: true,
    expiresIn: response.expiresIn,
    user: response.user,
  };
}
