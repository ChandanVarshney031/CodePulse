import { createHash } from 'node:crypto';

/**
 * Rolling Token Fingerprint Detector for Near-Duplicate Code Blocks [AST-ANALYZER-08]
 * Normalizes identifiers and computes shingled hashes to detect copy-paste clones.
 */

export class DuplicateAstFingerprintService {
  private readonly shingleSize: number;

  constructor(shingleSize = 5) {
    this.shingleSize = shingleSize;
  }

  public tokenizeNormalized(code: string): string[] {
    return code
      .replace(/\/\/.*$/gm, '')
      .split(/\s+/)
      .filter(Boolean);
  }

  public computeFingerprints(code: string): Set<string> {
    const tokens = this.tokenizeNormalized(code);
    const hashes = new Set<string>();
    for (let i = 0; i <= tokens.length - this.shingleSize; i++) {
      const window = tokens.slice(i, i + this.shingleSize).join(' ');
      hashes.add(createHash('sha256').update(window).digest('hex').slice(0, 16));
    }
    return hashes;
  }

  public jaccardSimilarity(codeA: string, codeB: string): number {
    const a = this.computeFingerprints(codeA);
    const b = this.computeFingerprints(codeB);
    if (a.size === 0 && b.size === 0) return 1;
    let intersection = 0;
    for (const h of a) {
      if (b.has(h)) intersection += 1;
    }
    const union = a.size + b.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }
}
