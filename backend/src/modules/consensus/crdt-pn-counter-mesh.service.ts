export interface PnCounterSnapshot {
  increments: Record<string, number>;
  decrements: Record<string, number>;
}

export class CrdtPnCounterMeshService {
  private readonly nodeId: string;
  private readonly increments: Map<string, number>;
  private readonly decrements: Map<string, number>;

  constructor(nodeId: string) {
    if (!nodeId) {
      throw new Error('nodeId must not be empty');
    }
    this.nodeId = nodeId;
    this.increments = new Map<string, number>();
    this.decrements = new Map<string, number>();
  }

  public increment(delta: number = 1): number {
    this.assertNonNegativeInteger(delta, 'increment');
    const next = (this.increments.get(this.nodeId) ?? 0) + delta;
    this.increments.set(this.nodeId, next);
    return this.value();
  }

  public decrement(delta: number = 1): number {
    this.assertNonNegativeInteger(delta, 'decrement');
    const next = (this.decrements.get(this.nodeId) ?? 0) + delta;
    this.decrements.set(this.nodeId, next);
    return this.value();
  }

  public value(): number {
    let pos = 0;
    let neg = 0;
    for (const v of this.increments.values()) {
      pos += v;
    }
    for (const v of this.decrements.values()) {
      neg += v;
    }
    return pos - neg;
  }

  public merge(remote: PnCounterSnapshot): number {
    for (const [replica, count] of Object.entries(remote.increments)) {
      if (!Number.isInteger(count) || count < 0) {
        throw new RangeError(`Invalid increment count for replica ${replica}`);
      }
      const local = this.increments.get(replica) ?? 0;
      if (count > local) {
        this.increments.set(replica, count);
      }
    }
    for (const [replica, count] of Object.entries(remote.decrements)) {
      if (!Number.isInteger(count) || count < 0) {
        throw new RangeError(`Invalid decrement count for replica ${replica}`);
      }
      const local = this.decrements.get(replica) ?? 0;
      if (count > local) {
        this.decrements.set(replica, count);
      }
    }
    return this.value();
  }

  public snapshot(): PnCounterSnapshot {
    return {
      increments: Object.fromEntries(this.increments.entries()),
      decrements: Object.fromEntries(this.decrements.entries()),
    };
  }

  private assertNonNegativeInteger(delta: number, op: string): void {
    if (!Number.isInteger(delta) || delta < 0) {
      throw new RangeError(`${op} delta must be a non-negative integer`);
    }
  }
}
