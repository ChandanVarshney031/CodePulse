/**
 * Distributed Quorum Lease Arbiter with Monotonic Fencing Tokens [DIST-ENGINE-01]
 * Prevents split-brain writes by issuing strictly increasing fencing tokens
 * only when a strict majority of cluster voters acknowledge the lease grant.
 */

export interface LeaseGrant {
  resourceId: string;
  holderId: string;
  fencingToken: number;
  expiresAtMs: number;
}

export class QuorumLeaseArbiterService {
  private readonly totalNodes: number;
  private readonly leaseDurationMs: number;
  private nextFencingToken = 0;
  private readonly leases = new Map<string, LeaseGrant>();

  constructor(totalNodes = 5, leaseDurationMs = 10_000) {
    if (totalNodes < 1 || totalNodes % 2 === 0) {
      throw new Error('Cluster size must be a positive odd integer for unambiguous quorum');
    }
    this.totalNodes = totalNodes;
    this.leaseDurationMs = leaseDurationMs;
  }

  public get quorumSize(): number {
    return Math.floor(this.totalNodes / 2) + 1;
  }

  public acquireLease(
    resourceId: string,
    holderId: string,
    acks: ReadonlyArray<string>,
    nowMs = Date.now(),
  ): LeaseGrant | null {
    const uniqueAcks = new Set(acks.filter((id) => id.trim().length > 0));
    if (uniqueAcks.size < this.quorumSize) {
      return null;
    }

    const existing = this.leases.get(resourceId);
    if (existing && existing.expiresAtMs > nowMs && existing.holderId !== holderId) {
      return null;
    }

    this.nextFencingToken += 1;
    const grant: LeaseGrant = {
      resourceId,
      holderId,
      fencingToken: this.nextFencingToken,
      expiresAtMs: nowMs + this.leaseDurationMs,
    };
    this.leases.set(resourceId, grant);
    return { ...grant };
  }

  public validateFencingToken(resourceId: string, token: number, nowMs = Date.now()): boolean {
    const active = this.leases.get(resourceId);
    if (!active || active.expiresAtMs <= nowMs) {
      return false;
    }
    return token >= active.fencingToken;
  }

  public releaseLease(resourceId: string, holderId: string): boolean {
    const active = this.leases.get(resourceId);
    if (!active || active.holderId !== holderId) {
      return false;
    }
    this.leases.delete(resourceId);
    return true;
  }
}
