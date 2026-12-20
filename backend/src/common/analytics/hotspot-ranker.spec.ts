import { ComplexityChurnHotspotRanker } from './hotspot-ranker';

describe('ComplexityChurnHotspotRanker', () => {
  it('ranks files by complexity * churn descending', () => {
    const ranker = new ComplexityChurnHotspotRanker();
    const ranked = ranker.rank(
      [
        { filePath: 'a.ts', cyclomaticComplexity: 5, commitChurnCount: 2 },
        { filePath: 'b.ts', cyclomaticComplexity: 10, commitChurnCount: 8 },
        { filePath: 'c.ts', cyclomaticComplexity: 4, commitChurnCount: 6 },
      ],
      2,
    );

    expect(ranked.map((r) => r.filePath)).toEqual(['b.ts', 'c.ts']);
    expect(ranked[0].hotspotScore).toBe(80);
  });
});
