import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Timing-Safe HMAC-SHA256 Webhook Signature Verifier [CRYPTO-GUARD-03]
 * Enforces replay window bounds and constant-time digest comparison.
 */

export class ConstantTimeHmacGateService {
  private readonly maxSkewSeconds: number;

  constructor(maxSkewSeconds = 300) {
    this.maxSkewSeconds = maxSkewSeconds;
  }

  public sign(payload: string, secret: string, timestampSec: number): string {
    return createHmac('sha256', secret).update(`${timestampSec}.${payload}`).digest('hex');
  }

  public verify(
    payload: string,
    secret: string,
    signatureHex: string,
    timestampSec: number,
    nowSec = Math.floor(Date.now() / 1000),
  ): boolean {
    if (Math.abs(nowSec - timestampSec) > this.maxSkewSeconds) {
      return false;
    }
    const expected = this.sign(payload, secret, timestampSec);
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(signatureHex, 'hex');
    if (a.length === 0 || a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(a, b);
  }
}
