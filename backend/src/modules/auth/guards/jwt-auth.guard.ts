import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  Optional,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TokenBlacklistService } from '../token-blacklist.service';
import { extractAuthCookie } from '../auth-cookies.util';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    @Optional() private readonly blacklistService?: TokenBlacklistService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const authHeader = request?.headers?.authorization;
    const bearerToken =
      authHeader &&
      typeof authHeader === 'string' &&
      authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : null;
    const token = extractAuthCookie(request, 'access') || bearerToken;

    if (this.blacklistService && token) {
      const isBlacklisted = await this.blacklistService.isTokenBlacklisted(token);
      if (isBlacklisted) {
        throw new UnauthorizedException('Token has been revoked');
      }
    }
    return super.canActivate(context) as Promise<boolean> | boolean;
  }

  handleRequest(err: any, user: any, info: any) {
    if (err || !user) {
      throw err || new UnauthorizedException('Authentication required');
    }
    return user;
  }
}
