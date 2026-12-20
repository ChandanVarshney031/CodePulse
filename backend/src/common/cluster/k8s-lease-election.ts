export interface K8sLeaseRecord {
  leaseName: string;
  holderIdentity: string;
  acquireTimeMs: number;
  renewTimeMs: number;
  leaseDurationMs: number;
}

export class K8sLeaseLeaderElection {
  private readonly leases = new Map<string, K8sLeaseRecord>();

  tryAcquireOrRenew(
    leaseName: string,
    candidateId: string,
    leaseDurationMs: number,
    nowMs: number,
  ): { isLeader: boolean; lease: K8sLeaseRecord } {
    if (leaseDurationMs <= 0) throw new Error('leaseDurationMs must be positive');
    const existing = this.leases.get(leaseName);

    if (!existing) {
      const lease: K8sLeaseRecord = {
        leaseName,
        holderIdentity: candidateId,
        acquireTimeMs: nowMs,
        renewTimeMs: nowMs,
        leaseDurationMs,
      };
      this.leases.set(leaseName, lease);
      return { isLeader: true, lease: { ...lease } };
    }

    const expired = nowMs >= existing.renewTimeMs + existing.leaseDurationMs;
    if (existing.holderIdentity === candidateId) {
      const updated: K8sLeaseRecord = { ...existing, renewTimeMs: nowMs, leaseDurationMs };
      this.leases.set(leaseName, updated);
      return { isLeader: true, lease: { ...updated } };
    }

    if (expired) {
      const takeover: K8sLeaseRecord = {
        leaseName,
        holderIdentity: candidateId,
        acquireTimeMs: nowMs,
        renewTimeMs: nowMs,
        leaseDurationMs,
      };
      this.leases.set(leaseName, takeover);
      return { isLeader: true, lease: { ...takeover } };
    }

    return { isLeader: false, lease: { ...existing } };
  }
}
