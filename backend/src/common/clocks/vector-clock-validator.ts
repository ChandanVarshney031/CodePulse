export type VectorClock = Readonly<Record<string, number>>;

export type CausalRelation = 'before' | 'after' | 'equal' | 'concurrent';

export interface CausalValidationResult {
  valid: boolean;
  relation: CausalRelation;
  missingDependencies: Array<{ replicaId: string; expected: number; actual: number }>;
}

export class VectorClockValidator {
  compare(a: VectorClock, b: VectorClock): CausalRelation {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    let aLess = false;
    let bLess = false;

    for (const key of keys) {
      const va = a[key] ?? 0;
      const vb = b[key] ?? 0;
      if (va < vb) aLess = true;
      if (va > vb) bLess = true;
    }

    if (aLess && bLess) return 'concurrent';
    if (aLess) return 'before';
    if (bLess) return 'after';
    return 'equal';
  }

  validateIncoming(
    localClock: VectorClock,
    incomingClock: VectorClock,
    senderId: string,
  ): CausalValidationResult {
    const missingDependencies: Array<{
      replicaId: string;
      expected: number;
      actual: number;
    }> = [];

    for (const [replicaId, incomingVal] of Object.entries(incomingClock)) {
      if (!Number.isInteger(incomingVal) || incomingVal < 0) {
        throw new Error(`Invalid vector clock counter for ${replicaId}`);
      }
      const localVal = localClock[replicaId] ?? 0;
      if (replicaId === senderId) {
        if (incomingVal !== localVal + 1) {
          missingDependencies.push({
            replicaId,
            expected: localVal + 1,
            actual: incomingVal,
          });
        }
      } else if (incomingVal > localVal) {
        missingDependencies.push({
          replicaId,
          expected: incomingVal,
          actual: localVal,
        });
      }
    }

    return {
      valid: missingDependencies.length === 0,
      relation: this.compare(localClock, incomingClock),
      missingDependencies,
    };
  }

  merge(localClock: VectorClock, incomingClock: VectorClock): Record<string, number> {
    const merged: Record<string, number> = { ...localClock };
    for (const [replicaId, value] of Object.entries(incomingClock)) {
      merged[replicaId] = Math.max(merged[replicaId] ?? 0, value);
    }
    return merged;
  }
}
