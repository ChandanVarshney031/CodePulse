import { BadRequestException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

export const DIGEST_UNSUBSCRIBE_TYPE = 'weekly_digest';
export const DEFAULT_UNSUBSCRIBE_TTL_SECONDS = 30 * 24 * 60 * 60;
const DEV_FALLBACK_SECRET = 'dev-only-digest-unsubscribe-secret';

export interface UnsubscribeTokenPayload {
  sub: string;
  type: typeof DIGEST_UNSUBSCRIBE_TYPE;
  iat: number;
  exp: number;
}

export interface SecretProvider {
  get<T = string>(key: string): T | undefined;
}

/**
 * Resolves the HMAC secret used to sign and verify one-click digest unsubscribe links.
 * Fails closed in production if neither DIGEST_UNSUBSCRIBE_SECRET nor JWT_SECRET is set.
 */
export function resolveDigestUnsubscribeSecret(
  configService?: SecretProvider,
): string {
  const configured =
    configService?.get<string>('DIGEST_UNSUBSCRIBE_SECRET') ||
    configService?.get<string>('JWT_SECRET') ||
    process.env.DIGEST_UNSUBSCRIBE_SECRET ||
    process.env.JWT_SECRET;

  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'DIGEST_UNSUBSCRIBE_SECRET or JWT_SECRET must be configured in production.',
    );
  }

  return DEV_FALLBACK_SECRET;
}

/**
 * Creates a stateless HMAC-SHA256 signed unsubscribe token for a user.
 */
export function signDigestUnsubscribeToken(
  userId: string,
  secret: string,
  options?: { ttlSeconds?: number; nowSeconds?: number },
): string {
  if (!userId || typeof userId !== 'string' || !userId.trim()) {
    throw new BadRequestException('Invalid userId for unsubscribe token');
  }
  if (!secret || typeof secret !== 'string' || !secret.trim()) {
    throw new Error('Signing secret is required for unsubscribe token');
  }

  const now =
    options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? DEFAULT_UNSUBSCRIBE_TTL_SECONDS;
  const payload: UnsubscribeTokenPayload = {
    sub: userId.trim(),
    type: DIGEST_UNSUBSCRIBE_TYPE,
    iat: now,
    exp: now + ttl,
  };

  const encodedPayload = Buffer.from(
    JSON.stringify(payload),
    'utf8',
  ).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies a signed unsubscribe token using constant-time HMAC comparison.
 */
export function verifyDigestUnsubscribeToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): UnsubscribeTokenPayload {
  if (!token || typeof token !== 'string') {
    throw new BadRequestException('Unsubscribe token is required');
  }
  if (!secret || typeof secret !== 'string' || !secret.trim()) {
    throw new Error('Verification secret is required for unsubscribe token');
  }

  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new BadRequestException('Invalid or expired unsubscribe token');
  }

  const [encodedPayload, providedSignature] = parts;
  const expectedSignature = createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new BadRequestException('Invalid or expired unsubscribe token');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    );
  } catch {
    throw new BadRequestException('Invalid or expired unsubscribe token');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed)
  ) {
    throw new BadRequestException('Invalid or expired unsubscribe token');
  }

  const record = parsed as Record<string, unknown>;
  if (
    typeof record.sub !== 'string' ||
    !record.sub.trim() ||
    record.type !== DIGEST_UNSUBSCRIBE_TYPE ||
    typeof record.exp !== 'number' ||
    !Number.isFinite(record.exp) ||
    record.exp <= nowSeconds
  ) {
    throw new BadRequestException('Invalid or expired unsubscribe token');
  }

  return {
    sub: record.sub,
    type: DIGEST_UNSUBSCRIBE_TYPE,
    iat: typeof record.iat === 'number' ? record.iat : 0,
    exp: record.exp,
  };
}
