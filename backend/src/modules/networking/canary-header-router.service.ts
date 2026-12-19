import { createHash } from 'node:crypto';

/**
 * Deterministic Canary Traffic Splitter [NET-MESH-10]
 * Routes requests to canary or stable upstream pools via explicit header
 * overrides or consistent hash bucketing.
 */

export class CanaryHeaderRouterService {
  private canaryWeightPct: number;

  constructor(canaryWeightPct = 10) {
    this.canaryWeightPct = Math.min(100, Math.max(0, canaryWeightPct));
  }

  public setCanaryWeight(weightPct: number): void {
    this.canaryWeightPct = Math.min(100, Math.max(0, weightPct));
  }

  public route(requestKey: string, overrideHeader?: string): 'CANARY' | 'STABLE' {
    if (overrideHeader === 'always') return 'CANARY';
    if (overrideHeader === 'never') return 'STABLE';
    if (this.canaryWeightPct === 0) return 'STABLE';
    if (this.canaryWeightPct === 100) return 'CANARY';

    const bucket = createHash('sha256').update(requestKey).digest().readUInt32BE(0) % 100;
    return bucket < this.canaryWeightPct ? 'CANARY' : 'STABLE';
  }
}
