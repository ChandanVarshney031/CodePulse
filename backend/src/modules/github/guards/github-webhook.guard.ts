import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import type { Request } from 'express';

export function resolveGithubWebhookSecret(): string {
  if (process.env.GITHUB_WEBHOOK_SECRET) {
    return process.env.GITHUB_WEBHOOK_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    return '';
  }
  return 'codepulse-webhook-secret';
}

export function verifyGithubWebhookSignature(
  payload: string | Buffer,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature || !secret) {
    return false;
  }
  const hmac = crypto.createHmac('sha256', secret);
  const digest = `sha256=${hmac.update(payload).digest('hex')}`;
  const sigBuf = Buffer.from(signature);
  const digestBuf = Buffer.from(digest);
  if (sigBuf.length !== digestBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, digestBuf);
}

@Injectable()
export class GithubWebhookGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context
      .switchToHttp()
      .getRequest<Request & { rawBody?: Buffer }>();
    const rawSig = req.headers?.['x-hub-signature-256'];
    const signature = typeof rawSig === 'string' ? rawSig : undefined;
    const rawPayload = req.rawBody ?? JSON.stringify(req.body ?? {});
    const secret = resolveGithubWebhookSecret();

    if (!verifyGithubWebhookSignature(rawPayload, signature, secret)) {
      throw new UnauthorizedException('Invalid or missing HMAC signature');
    }
    return true;
  }
}
