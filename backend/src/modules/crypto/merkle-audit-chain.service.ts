import { createHash } from 'node:crypto';

/**
 * Tamper-Evident SHA-256 Hash-Chained Audit Log Ledger [CRYPTO-GUARD-07]
 * Links every audit event to its predecessor hash so any retroactive edit
 * invalidates the chain integrity check.
 */

export interface AuditChainEntry {
  seq: number;
  actor: string;
  action: string;
  prevHash: string;
  entryHash: string;
}

export class MerkleAuditChainService {
  private readonly entries: AuditChainEntry[] = [];

  private computeHash(seq: number, actor: string, action: string, prevHash: string): string {
    return createHash('sha256').update(`${seq}|${actor}|${action}|${prevHash}`).digest('hex');
  }

  public append(actor: string, action: string): AuditChainEntry {
    const seq = this.entries.length;
    const prevHash = seq === 0 ? '0'.repeat(64) : this.entries[seq - 1].entryHash;
    const entryHash = this.computeHash(seq, actor, action, prevHash);
    const entry: AuditChainEntry = { seq, actor, action, prevHash, entryHash };
    this.entries.push(entry);
    return { ...entry };
  }

  public verifyIntegrity(chain: ReadonlyArray<AuditChainEntry> = this.entries): boolean {
    let expectedPrev = '0'.repeat(64);
    for (let i = 0; i < chain.length; i++) {
      const e = chain[i];
      if (e.seq !== i || e.prevHash !== expectedPrev) {
        return false;
      }
      const recomputed = this.computeHash(e.seq, e.actor, e.action, e.prevHash);
      if (recomputed !== e.entryHash) {
        return false;
      }
      expectedPrev = e.entryHash;
    }
    return true;
  }
}
