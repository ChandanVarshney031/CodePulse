import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * Adaptive Scrypt Password KDF Tuner [CRYPTO-GUARD-06]
 * Hashes secrets with per-credential random 16-byte salts and verifies
 * digests using constant-time comparison.
 */

export class ScryptCredentialKdfService {
  private readonly costN: number;

  constructor(costN = 16384) {
    this.costN = costN;
  }

  public hashSecret(secret: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(secret, salt, 64, { N: this.costN, r: 8, p: 1 }).toString('hex');
    return `scrypt$${this.costN}$${salt}$${derived}`;
  }

  public verifySecret(secret: string, encodedHash: string): boolean {
    const parts = encodedHash.split('$');
    if (parts.length !== 4 || parts[0] !== 'scrypt') {
      return false;
    }
    const n = Number(parts[1]);
    const salt = parts[2];
    const expected = Buffer.from(parts[3], 'hex');
    const actual = scryptSync(secret, salt, expected.length, { N: n, r: 8, p: 1 });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}
