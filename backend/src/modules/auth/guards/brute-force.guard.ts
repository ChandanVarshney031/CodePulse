import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { isIP } from 'net';
import { BruteForceService } from '../brute-force.service';

@Injectable()
export class BruteForceGuard implements CanActivate {
  constructor(private readonly bruteForceService: BruteForceService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    // Extract target identifier from body (normalized to match AuthService)
    const body = request.body || {};
    const rawIdentifier = body.email || body.username || body.authEmail;
    const identifier =
      typeof rawIdentifier === 'string' ? rawIdentifier.trim().toLowerCase() : rawIdentifier;

    // Extract sanitized client IP address with strict validation
    const ip = this.extractClientIp(request);

    // Check account lockout status across both user and IP dimensions
    const lockout = await this.bruteForceService.getLockout(identifier, ip);

    if (lockout.isLocked) {
      if (response && typeof response.setHeader === 'function') {
        response.setHeader('Retry-After', lockout.retryAfterSeconds.toString());
        response.setHeader('X-Account-Locked', 'true');
        response.setHeader('X-Retry-After-Seconds', lockout.retryAfterSeconds.toString());
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: lockout.requiresEmailUnlock
            ? 'Account is locked due to 10+ failed login attempts. An email unlock link has been dispatched.'
            : `Account is temporarily locked due to excessive failed login attempts. Please try again in ${lockout.retryAfterSeconds} seconds.`,
          retryAfterSeconds: lockout.retryAfterSeconds,
          requiresEmailUnlock: lockout.requiresEmailUnlock,
          attemptCount: lockout.attemptCount,
          lockoutTier: lockout.lockoutTier,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private extractClientIp(req: any): string {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (forwarded) {
      const candidates =
        typeof forwarded === 'string'
          ? forwarded.split(',').map((p: string) => p.trim())
          : Array.isArray(forwarded)
            ? forwarded.map((p: any) => (typeof p === 'string' ? p.trim() : ''))
            : [];

      for (const candidate of candidates) {
        if (candidate && isIP(candidate) !== 0) {
          return candidate;
        }
      }
    }

    if (req.ips && Array.isArray(req.ips) && req.ips.length > 0) {
      for (const ip of req.ips) {
        if (typeof ip === 'string' && isIP(ip.trim()) !== 0) {
          return ip.trim();
        }
      }
    }

    const fallback =
      req.ip ||
      req.socket?.remoteAddress ||
      req.connection?.remoteAddress ||
      '127.0.0.1';

    return typeof fallback === 'string' && isIP(fallback.trim()) !== 0
      ? fallback.trim()
      : '127.0.0.1';
  }
}
