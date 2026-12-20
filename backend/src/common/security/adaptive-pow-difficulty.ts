import { createHash } from 'node:crypto';

export interface PowDifficultyOptions {
  baseDifficulty?: number;
  minDifficulty?: number;
  maxDifficulty?: number;
  abuseThreshold?: number;
}

export class AdaptivePowDifficultyScaler {
  private readonly baseDifficulty: number;
  private readonly minDifficulty: number;
  private readonly maxDifficulty: number;
  private readonly abuseThreshold: number;

  constructor(options: PowDifficultyOptions = {}) {
    this.baseDifficulty = options.baseDifficulty ?? 3;
    this.minDifficulty = options.minDifficulty ?? 2;
    this.maxDifficulty = options.maxDifficulty ?? 7;
    this.abuseThreshold = options.abuseThreshold ?? 0.5;
  }

  computeDifficulty(abuseScore: number): number {
    if (!Number.isFinite(abuseScore) || abuseScore < 0) {
      throw new Error('abuseScore must be a non-negative finite number');
    }

    if (abuseScore < this.abuseThreshold) {
      return Math.max(this.minDifficulty, this.baseDifficulty);
    }

    const extra = Math.floor((abuseScore - this.abuseThreshold) * 4) + 1;
    return Math.min(this.maxDifficulty, this.baseDifficulty + extra);
  }

  verifySolution(challenge: string, nonce: string, difficulty: number): boolean {
    if (!challenge || !nonce || difficulty < 1) {
      return false;
    }
    const hash = createHash('sha256')
      .update(`${challenge}:${nonce}`)
      .digest('hex');
    return hash.startsWith('0'.repeat(difficulty));
  }
}
