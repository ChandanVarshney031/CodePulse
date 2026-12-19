import { hkdfSync } from 'node:crypto';

export interface DerivedKeyRecord {
  keyId: string;
  epoch: number;
  purpose: string;
  keyMaterial: Buffer;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface KeyRotationScheduleOptions {
  rotationIntervalMs?: number;
  graceWindowMs?: number;
  keyLengthBytes?: number;
}

export class HkdfKeyDerivationService {
  private readonly rotationIntervalMs: number;
  private readonly graceWindowMs: number;
  private readonly keyLengthBytes: number;

  constructor(options?: KeyRotationScheduleOptions) {
    this.rotationIntervalMs = options?.rotationIntervalMs ?? 86_400_000;
    this.graceWindowMs = options?.graceWindowMs ?? 3_600_000;
    this.keyLengthBytes = options?.keyLengthBytes ?? 32;

    if (!Number.isFinite(this.rotationIntervalMs) || this.rotationIntervalMs <= 0) {
      throw new RangeError('rotationIntervalMs must be a positive finite number');
    }
    if (!Number.isFinite(this.graceWindowMs) || this.graceWindowMs < 0) {
      throw new RangeError('graceWindowMs must be a non-negative finite number');
    }
    if (!Number.isInteger(this.keyLengthBytes) || this.keyLengthBytes < 16 || this.keyLengthBytes > 64) {
      throw new RangeError('keyLengthBytes must be an integer between 16 and 64');
    }
  }

  public getEpochForTimestamp(timestampMs: number): number {
    if (!Number.isFinite(timestampMs) || timestampMs < 0) {
      throw new RangeError('timestampMs must be a non-negative finite number');
    }
    return Math.floor(timestampMs / this.rotationIntervalMs);
  }

  public deriveKey(
    masterSecret: Buffer | string,
    salt: Buffer | string,
    purpose: string,
    epoch: number,
  ): DerivedKeyRecord {
    if (!masterSecret || (Buffer.isBuffer(masterSecret) && masterSecret.length === 0)) {
      throw new Error('masterSecret must not be empty');
    }
    if (!purpose) {
      throw new Error('purpose must not be empty');
    }
    if (!Number.isInteger(epoch) || epoch < 0) {
      throw new RangeError('epoch must be a non-negative integer');
    }

    const info = Buffer.from(`codepulse:v1:${purpose}:epoch:${epoch}`, 'utf8');
    const derivedArrayBuffer = hkdfSync('sha256', masterSecret, salt, info, this.keyLengthBytes);
    const keyMaterial = Buffer.from(derivedArrayBuffer);
    const createdAtMs = epoch * this.rotationIntervalMs;

    return {
      keyId: `${purpose}-v${epoch}`,
      epoch,
      purpose,
      keyMaterial,
      createdAtMs,
      expiresAtMs: createdAtMs + this.rotationIntervalMs + this.graceWindowMs,
    };
  }

  public getActiveAndPreviousKeys(
    masterSecret: Buffer | string,
    salt: Buffer | string,
    purpose: string,
    nowMs: number = Date.now(),
  ): { current: DerivedKeyRecord; previous: DerivedKeyRecord | null } {
    const currentEpoch = this.getEpochForTimestamp(nowMs);
    const current = this.deriveKey(masterSecret, salt, purpose, currentEpoch);
    if (currentEpoch === 0) {
      return { current, previous: null };
    }
    const previous = this.deriveKey(masterSecret, salt, purpose, currentEpoch - 1);
    return {
      current,
      previous: previous.expiresAtMs >= nowMs ? previous : null,
    };
  }
}
