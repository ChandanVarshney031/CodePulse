export interface SemanticDiffResult {
  equivalent: boolean;
  normalizedLeft: string;
  normalizedRight: string;
}

export class AstNormalizedSemanticDiff {
  normalize(source: string): string {
    return source
      .replace(/\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  diff(left: string, right: string): SemanticDiffResult {
    const normalizedLeft = this.normalize(left);
    const normalizedRight = this.normalize(right);
    return {
      equivalent: normalizedLeft === normalizedRight,
      normalizedLeft,
      normalizedRight,
    };
  }
}
