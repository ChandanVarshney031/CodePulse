/**
 * State-Based PN-Counter CRDT Merge Engine [DIST-ENGINE-09]
 * Supports commutative, associative, and idempotent distributed increments
 * and decrements across disconnected replicas without coordination.
 */

export interface PnCounterState {
  p: Record<string, number>;
  n: Record<string, number>;
}

export class CrdtPnCounterMeshService {
  private readonly state: PnCounterState = { p: {}, n: {} };

  public increment(nodeId: string, amount = 1): number {
    if (amount < 0) throw new Error('Use decrement() for negative deltas');
    this.state.p[nodeId] = (this.state.p[nodeId] ?? 0) + amount;
    return this.value();
  }

  public decrement(nodeId: string, amount = 1): number {
    if (amount < 0) throw new Error('Amount must be non-negative');
    this.state.n[nodeId] = (this.state.n[nodeId] ?? 0) + amount;
    return this.value();
  }

  public merge(remote: PnCounterState): number {
    for (const [k, v] of Object.entries(remote.p)) {
      this.state.p[k] = Math.max(this.state.p[k] ?? 0, v);
    }
    for (const [k, v] of Object.entries(remote.n)) {
      this.state.n[k] = Math.max(this.state.n[k] ?? 0, v);
    }
    return this.value();
  }

  public value(): number {
    const pos = Object.values(this.state.p).reduce((a, b) => a + b, 0);
    const neg = Object.values(this.state.n).reduce((a, b) => a + b, 0);
    return pos - neg;
  }

  public snapshot(): PnCounterState {
    return { p: { ...this.state.p }, n: { ...this.state.n } };
  }
}
