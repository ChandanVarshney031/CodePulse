/**
 * Shannon Entropy & Credential Leak Scanner [AST-ANALYZER-09]
 * Detects high-entropy secret literals and known API key prefixes in diffs.
 */

export class SecretEntropyScannerService {
  public shannonEntropy(input: string): number {
    if (input.length === 0) return 0;
    const freq = new Map<string, number>();
    for (const ch of input) {
      freq.set(ch, (freq.get(ch) ?? 0) + 1);
    }
    let entropy = 0;
    for (const count of freq.values()) {
      const p = count / input.length;
      entropy -= p * Math.log2(p);
    }
    return entropy;
  }

  public isPotentialSecret(token: string, minEntropy = 3.8): boolean {
    if (/^(ghp_|sk_live_|AKIA)[A-Za-z0-9_]{12,}$/.test(token)) {
      return true;
    }
    return token.length >= 20 && this.shannonEntropy(token) >= minEntropy;
  }
}
