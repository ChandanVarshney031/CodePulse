import { createHmac, timingSafeEqual } from 'node:crypto';

<<<<<<< HEAD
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
=======
export type HmacRejectionReason =
  | 'missing_secret'
  | 'invalid_timestamp'
  | 'replay_window_expired'
  | 'invalid_signature_format'
  | 'signature_mismatch'
  | 'replay_detected';

export interface HmacVerificationResult {
  valid: boolean;
  reason?: HmacRejectionReason;
}

export interface HmacGateOptions {
  replayWindowMs?: number;
  preventReplayCache?: boolean;
  maxCacheEntries?: number;
}

export class ConstantTimeHmacGateService {
  private readonly replayWindowMs: number;
  private readonly preventReplayCache: boolean;
  private readonly maxCacheEntries: number;
  private readonly seenSignatures: Map<string, number>;

  constructor(options?: HmacGateOptions) {
    this.replayWindowMs = options?.replayWindowMs ?? 300_000;
    this.preventReplayCache = options?.preventReplayCache ?? true;
    this.maxCacheEntries = options?.maxCacheEntries ?? 10_000;
    this.seenSignatures = new Map<string, number>();

    if (!Number.isFinite(this.replayWindowMs) || this.replayWindowMs <= 0) {
      throw new RangeError('replayWindowMs must be a positive finite number');
    }
    if (!Number.isInteger(this.maxCacheEntries) || this.maxCacheEntries <= 0) {
      throw new RangeError('maxCacheEntries must be a positive integer');
    }
  }

  public sign(payload: string | Buffer, timestampMs: number, secret: string): string {
    if (!secret) {
      throw new Error('HMAC secret must not be empty');
    }
    if (!Number.isFinite(timestampMs) || timestampMs < 0) {
      throw new RangeError('timestampMs must be a non-negative finite number');
    }
    const digest = this.computeDigest(payload, timestampMs, secret);
    return `sha256=${digest}`;
  }

  public verify(
    payload: string | Buffer,
    signatureHeader: string,
    timestampMs: number,
    secret: string,
    nowMs: number = Date.now(),
  ): HmacVerificationResult {
    if (!secret) {
      return { valid: false, reason: 'missing_secret' };
    }
    if (!Number.isFinite(timestampMs) || !Number.isFinite(nowMs) || timestampMs < 0) {
      return { valid: false, reason: 'invalid_timestamp' };
    }
    if (Math.abs(nowMs - timestampMs) > this.replayWindowMs) {
      return { valid: false, reason: 'replay_window_expired' };
    }

    const normalizedHex = this.extractHexDigest(signatureHeader);
    if (!normalizedHex) {
      return { valid: false, reason: 'invalid_signature_format' };
    }

    const expectedHex = this.computeDigest(payload, timestampMs, secret);
    const providedBuf = Buffer.from(normalizedHex, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');

    if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
      return { valid: false, reason: 'signature_mismatch' };
    }

    if (this.preventReplayCache) {
      this.evictExpired(nowMs);
      const replayKey = `${timestampMs}:${normalizedHex}`;
      if (this.seenSignatures.has(replayKey)) {
        return { valid: false, reason: 'replay_detected' };
      }
      if (this.seenSignatures.size >= this.maxCacheEntries) {
        const oldestKey = this.seenSignatures.keys().next().value;
        if (oldestKey !== undefined) {
          this.seenSignatures.delete(oldestKey);
        }
      }
      this.seenSignatures.set(replayKey, timestampMs + this.replayWindowMs);
    }

    return { valid: true };
  }

  private computeDigest(payload: string | Buffer, timestampMs: number, secret: string): string {
    const hmac = createHmac('sha256', secret);
    hmac.update(`${timestampMs}.`);
    hmac.update(payload);
    return hmac.digest('hex');
  }

  private extractHexDigest(signatureHeader: string): string | null {
    if (typeof signatureHeader !== 'string') {
      return null;
    }
    const trimmed = signatureHeader.trim();
    const hex = trimmed.startsWith('sha256=') ? trimmed.slice(7) : trimmed;
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      return null;
    }
    return hex.toLowerCase();
  }

  private evictExpired(nowMs: number): void {
    for (const [key, expiresAt] of this.seenSignatures.entries()) {
      if (expiresAt < nowMs) {
        this.seenSignatures.delete(key);
      }
    }
>>>>>>> origin/main
  }
}
