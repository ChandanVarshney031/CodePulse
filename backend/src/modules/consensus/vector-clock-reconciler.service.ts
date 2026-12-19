/**
 * Vector Clock Causal Ordering & Sibling Conflict Detector [DIST-ENGINE-03]
 * Compares logical vector clocks across replicas to distinguish causal dominance
 * from concurrent writes requiring application-level CRDT/sibling resolution.
 */

export type CausalRelation = 'BEFORE' | 'AFTER' | 'EQUAL' | 'CONCURRENT';
export type VectorClock = Record<string, number>;

export class VectorClockReconcilerService {
  public increment(clock: VectorClock, nodeId: string): VectorClock {
    return {
      ...clock,
      [nodeId]: (clock[nodeId] ?? 0) + 1,
    };
  }

  public merge(a: VectorClock, b: VectorClock): VectorClock {
    const merged: VectorClock = { ...a };
    for (const [nodeId, counter] of Object.entries(b)) {
      merged[nodeId] = Math.max(merged[nodeId] ?? 0, counter);
    }
    return merged;
  }

  public compare(a: VectorClock, b: VectorClock): CausalRelation {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    let aLess = false;
    let bLess = false;

    for (const key of keys) {
      const va = a[key] ?? 0;
      const vb = b[key] ?? 0;
      if (va < vb) aLess = true;
      if (vb < va) bLess = true;
      if (aLess && bLess) return 'CONCURRENT';
    }

    if (aLess) return 'BEFORE';
    if (bLess) return 'AFTER';
    return 'EQUAL';
  }
}
