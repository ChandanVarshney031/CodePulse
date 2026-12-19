import { describe, expect, it } from 'vitest';
import { classifyPrSize, computePrSizeDistribution } from './pr-size-distribution';

describe('pr-size-distribution (#8404)', () => {
  it('classifies PR sizes into XS, S, M, L, and XL buckets by additions + deletions', () => {
    expect(classifyPrSize(5, 5)).toBe('XS');
    expect(classifyPrSize(30, 20)).toBe('S');
    expect(classifyPrSize(120, 80)).toBe('M');
    expect(classifyPrSize(300, 150)).toBe('L');
    expect(classifyPrSize(400, 200)).toBe('XL');
  });

  it('reports insufficient data when fewer than 5 PRs are provided', () => {
    const dist = computePrSizeDistribution([
      { additions: 10, deletions: 2 },
      { additions: 40, deletions: 10 },
    ]);
    expect(dist.sufficientData).toBe(false);
    expect(dist.insight).toContain('At least 5 merged pull requests');
  });

  it('computes median, under-200-lines share, and accessible summary for 5+ PRs', () => {
    const dist = computePrSizeDistribution([
      { additions: 4, deletions: 4 },
      { additions: 20, deletions: 10 },
      { additions: 80, deletions: 40 },
      { additions: 100, deletions: 50 },
      { additions: 500, deletions: 100 },
    ]);

    expect(dist.sufficientData).toBe(true);
    expect(dist.medianLinesChanged).toBe(120);
    expect(dist.under200LinesShare).toBe(80);
    expect(dist.accessibleSummary).toContain('PR size distribution across 5 PRs');
  });
});
