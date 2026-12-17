import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { isAllowedHttpOrigin } from '../config/http-cors';
import { SKIP_CSRF_KEY } from '../decorators/skip-csrf.decorator';
import {
  DEFAULT_CSRF_SECRET,
  SAFE_HTTP_METHODS,
  compareCsrfTokens,
  extractCsrfCookie,
  extractCsrfHeader,
  validateRequestOrigin,
  verifyCsrfTokenSignature,
} from '../security/csrf.util';
import { hasAnyAuthCookie } from '../../modules/auth/auth-cookies.util';

/**
 * Global CSRF protection guard for browser cookie sessions and state-changing auth routes.
 * Preserves Bearer/API-key non-cookie clients while still enforcing origin checks on all
 * state-changing requests.
 */
@Injectable()
export class CookieCsrfGuard implements CanActivate {
  private readonly secret: string;
  private readonly allowedOrigins: string[];

  constructor(
    @Optional() private readonly reflector?: Reflector,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.secret =
      this.configService?.get<string>('CSRF_SECRET') ||
      this.configService?.get<string>('JWT_SECRET') ||
      DEFAULT_CSRF_SECRET;

    const rawAllowed =
      this.configService?.get<string>('ALLOWED_ORIGINS') ||
      process.env.ALLOWED_ORIGINS ||
      '';
    this.allowedOrigins = rawAllowed
      ? rawAllowed.split(',').map((o) => o.trim())
      : [];
  }

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector) {
      const skipCsrf = this.reflector.getAllAndOverride<boolean>(
        SKIP_CSRF_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (skipCsrf) {
        return true;
      }
    }

    const req = context.switchToHttp().getRequest<Request>();
    const method = req.method ? req.method.toUpperCase() : 'GET';
    if (SAFE_HTTP_METHODS.has(method)) {
      return true;
    }

    // Reject untrusted cross-site Origin / Referer on all state-changing requests
    const originHeader = req.headers?.origin;
    const isOriginValid =
      validateRequestOrigin(req, this.allowedOrigins) ||
      (typeof originHeader === 'string' && isAllowedHttpOrigin(originHeader));
    if (!isOriginValid) {
      throw new ForbiddenException(
        'Cross-origin request rejected by CSRF defense',
      );
    }

    const hasBearerOrApiKey = Boolean(
      (typeof req.headers?.authorization === 'string' &&
        req.headers.authorization.startsWith('Bearer ')) ||
        req.headers?.['x-api-key'],
    );
    const hasCookieAuth = hasAnyAuthCookie(req);
    const path = (req.originalUrl || req.url || '').split('?')[0];
    const isCookieSessionEndpoint =
      path.endsWith('/auth/logout') ||
      path.endsWith('/auth/refresh') ||
      path.endsWith('/auth/session/migrate');

    // Pure non-cookie API clients (Bearer / API Key without auth cookies) are not CSRF-exposed
    if (hasBearerOrApiKey && !hasCookieAuth && !isCookieSessionEndpoint) {
      return true;
    }

    const requiresDoubleSubmit =
      hasCookieAuth ||
      (isCookieSessionEndpoint &&
        Boolean(req.headers?.origin || req.headers?.referer || req.headers?.cookie));

    if (!requiresDoubleSubmit) {
      return true;
    }

    const headerToken = extractCsrfHeader(req);
    if (!headerToken) {
      throw new ForbiddenException(
        'CSRF token missing in request header (x-csrf-token required)',
      );
    }

    const cookieToken = extractCsrfCookie(req);
    if (!cookieToken) {
      throw new ForbiddenException(
        'CSRF cookie missing (__Host-csrf-token required)',
      );
    }

    if (!verifyCsrfTokenSignature(cookieToken, this.secret)) {
      throw new ForbiddenException('Invalid CSRF token signature in cookie');
    }

    if (!verifyCsrfTokenSignature(headerToken, this.secret)) {
      throw new ForbiddenException('Invalid CSRF token signature in header');
    }

    if (!compareCsrfTokens(headerToken, cookieToken)) {
      throw new ForbiddenException(
        'CSRF token mismatch between header and cookie',
      );
    }

    return true;
  }
}
