import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * SPKI Public Key Fingerprint Pinset Validator [CRYPTO-GUARD-09]
 * Verifies peer mTLS public keys against an allowlisted SHA-256 pinset.
 */

export class PkcsKeyFingerprintService {
  private readonly pins = new Set<string>();

  public computePin(spkiDer: Buffer): string {
    return `sha256/${createHash('sha256').update(spkiDer).digest('base64')}`;
  }

  public addPin(pin: string): void {
    this.pins.add(pin);
  }

  public isPinned(spkiDer: Buffer): boolean {
    const candidate = Buffer.from(this.computePin(spkiDer), 'utf8');
    for (const pin of this.pins) {
      const target = Buffer.from(pin, 'utf8');
      if (candidate.length === target.length && timingSafeEqual(candidate, target)) {
        return true;
      }
    }
    return false;
  }
}
