import { randomBytes } from 'node:crypto';

/**
 * TLS Session Ticket Key (STEK) Rotator [NET-MESH-05]
 * Maintains a bounded ring of active and prior ticket encryption keys
 * so zero-downtime key rotation does not invalidate in-flight TLS resumptions.
 */

export interface TicketKey {
  keyId: string;
  secretHex: string;
  createdAtMs: number;
}

export class TlsSessionTicketRotatorService {
  private readonly maxRetainedKeys: number;
  private readonly keys: TicketKey[] = [];

  constructor(maxRetainedKeys = 3) {
    this.maxRetainedKeys = maxRetainedKeys;
  }

  public rotateKey(nowMs = Date.now()): TicketKey {
    const next: TicketKey = {
      keyId: randomBytes(4).toString('hex'),
      secretHex: randomBytes(48).toString('hex'),
      createdAtMs: nowMs,
    };
    this.keys.unshift(next);
    if (this.keys.length > this.maxRetainedKeys) {
      this.keys.pop();
    }
    return { ...next };
  }

  public getEncryptKey(): TicketKey | null {
    return this.keys[0] ? { ...this.keys[0] } : null;
  }

  public findDecryptKey(keyId: string): TicketKey | null {
    const found = this.keys.find((k) => k.keyId === keyId);
    return found ? { ...found } : null;
  }
}
