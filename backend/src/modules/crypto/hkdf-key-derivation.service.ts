import { hkdfSync } from 'node:crypto';

/**
 * HKDF-SHA256 Hierarchical Key Derivation & Rotation Scheduler [CRYPTO-GUARD-01]
 * Derives isolated tenant- and purpose-scoped subkeys from a master key
 * using RFC 5869 HKDF-SHA256 without exposing raw root key material.
 */

export interface DerivedKeyMaterial {
  keyId: string;
  version: number;
  derivedHex: string;
  expiresAtMs: number;
}

export class HkdfKeyDerivationService {
  private readonly keyVersions = new Map<string, number>();

  public deriveSubkey(
    masterSecret: Buffer,
    tenantId: string,
    purpose: string,
    lengthBytes = 32,
    ttlMs = 86_400_000,
    nowMs = Date.now(),
  ): DerivedKeyMaterial {
    const scope = `${tenantId}:${purpose}`;
    const version = this.keyVersions.get(scope) ?? 1;
    const salt = Buffer.from(`codepulse-v${version}`, 'utf8');
    const info = Buffer.from(scope, 'utf8');
    const derived = Buffer.from(hkdfSync('sha256', masterSecret, salt, info, lengthBytes));

    return {
      keyId: `${scope}:v${version}`,
      version,
      derivedHex: derived.toString('hex'),
      expiresAtMs: nowMs + ttlMs,
    };
  }

  public rotateScope(tenantId: string, purpose: string): number {
    const scope = `${tenantId}:${purpose}`;
    const next = (this.keyVersions.get(scope) ?? 1) + 1;
    this.keyVersions.set(scope, next);
    return next;
  }
}
