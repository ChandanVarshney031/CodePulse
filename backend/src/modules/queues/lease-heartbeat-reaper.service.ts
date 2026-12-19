/**
 * Worker Job Lease Heartbeat Tracker [QUEUE-SCHED-08]
 * Tracks active worker heartbeats and reclaims orphaned locked jobs when leases expire.
 */

export interface JobLease {
  jobId: string;
  workerId: string;
  leaseExpiresAtMs: number;
}

export class LeaseHeartbeatReaperService {
  private readonly leaseTtlMs: number;
  private readonly activeLeases = new Map<string, JobLease>();

  constructor(leaseTtlMs = 5000) {
    this.leaseTtlMs = leaseTtlMs;
  }

  public claim(jobId: string, workerId: string, nowMs = Date.now()): boolean {
    const existing = this.activeLeases.get(jobId);
    if (existing && existing.leaseExpiresAtMs > nowMs) {
      return false;
    }
    this.activeLeases.set(jobId, { jobId, workerId, leaseExpiresAtMs: nowMs + this.leaseTtlMs });
    return true;
  }

  public renew(jobId: string, workerId: string, nowMs = Date.now()): boolean {
    const existing = this.activeLeases.get(jobId);
    if (!existing || existing.workerId !== workerId || existing.leaseExpiresAtMs <= nowMs) {
      return false;
    }
    existing.leaseExpiresAtMs = nowMs + this.leaseTtlMs;
    return true;
  }

  public reapOrphaned(nowMs = Date.now()): string[] {
    const reclaimed: string[] = [];
    for (const [jobId, lease] of this.activeLeases.entries()) {
      if (lease.leaseExpiresAtMs <= nowMs) {
        this.activeLeases.delete(jobId);
        reclaimed.push(jobId);
      }
    }
    return reclaimed;
  }
}
