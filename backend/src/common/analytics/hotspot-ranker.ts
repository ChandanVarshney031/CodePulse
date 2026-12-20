export interface FileHotspotInput {
  filePath: string;
  cyclomaticComplexity: number;
  commitChurnCount: number;
  linesOfCode?: number;
}

export interface RankedHotspot extends FileHotspotInput {
  hotspotScore: number;
}

export class ComplexityChurnHotspotRanker {
  rank(files: FileHotspotInput[], topN?: number): RankedHotspot[] {
    const ranked = files
      .map((f) => ({
        ...f,
        hotspotScore:
          Math.max(0, f.cyclomaticComplexity) *
          Math.max(0, f.commitChurnCount),
      }))
      .sort((a, b) => b.hotspotScore - a.hotspotScore);

    return topN !== undefined && topN >= 0 ? ranked.slice(0, topN) : ranked;
  }
}
