export type PrSizeBucket = 'XS' | 'S' | 'M' | 'L' | 'XL';

export interface PrSizeSample {
  additions: number;
  deletions: number;
}

export interface PrSizeBucketCount {
  bucket: PrSizeBucket;
  label: string;
  count: number;
  percentage: number;
}

export interface PrSizeDistribution {
  sufficientData: boolean;
  totalPrs: number;
  medianLinesChanged: number;
  under200LinesShare: number;
  buckets: PrSizeBucketCount[];
  insight: string;
  accessibleSummary: string;
}

export const PR_SIZE_THRESHOLDS: ReadonlyArray<{
  bucket: PrSizeBucket;
  maxLines: number;
  label: string;
}> = [
  { bucket: 'XS', maxLines: 10, label: 'XS (0–10 lines)' },
  { bucket: 'S', maxLines: 50, label: 'S (11–50 lines)' },
  { bucket: 'M', maxLines: 200, label: 'M (51–200 lines)' },
  { bucket: 'L', maxLines: 500, label: 'L (201–500 lines)' },
  { bucket: 'XL', maxLines: Number.POSITIVE_INFINITY, label: 'XL (501+ lines)' },
];

export function classifyPrSize(additions: number, deletions: number): PrSizeBucket {
  const totalLines = Math.max(0, additions) + Math.max(0, deletions);
  for (const tier of PR_SIZE_THRESHOLDS) {
    if (totalLines <= tier.maxLines) {
      return tier.bucket;
    }
  }
  return 'XL';
}

export function computePrSizeDistribution(prs: PrSizeSample[]): PrSizeDistribution {
  const counts: Record<PrSizeBucket, number> = { XS: 0, S: 0, M: 0, L: 0, XL: 0 };
  const sizes: number[] = [];
  let under200Count = 0;

  for (const pr of prs) {
    const lines = Math.max(0, pr.additions) + Math.max(0, pr.deletions);
    sizes.push(lines);
    if (lines <= 200) {
      under200Count += 1;
    }
    counts[classifyPrSize(pr.additions, pr.deletions)] += 1;
  }

  const totalPrs = prs.length;
  sizes.sort((a, b) => a - b);
  const medianLinesChanged =
    totalPrs === 0
      ? 0
      : totalPrs % 2 === 1
        ? sizes[(totalPrs - 1) / 2]
        : Math.round((sizes[totalPrs / 2 - 1] + sizes[totalPrs / 2]) / 2);

  const under200LinesShare = totalPrs === 0 ? 0 : Math.round((under200Count / totalPrs) * 100);
  const sufficientData = totalPrs >= 5;

  const buckets: PrSizeBucketCount[] = PR_SIZE_THRESHOLDS.map((tier) => ({
    bucket: tier.bucket,
    label: tier.label,
    count: counts[tier.bucket],
    percentage: totalPrs === 0 ? 0 : Math.round((counts[tier.bucket] / totalPrs) * 100),
  }));

  const insight = !sufficientData
    ? `At least 5 merged pull requests are required to compute a reliable size distribution (${totalPrs}/5).`
    : `${under200LinesShare}% of merged PRs are under 200 changed lines (median ${medianLinesChanged} lines).`;

  const accessibleSummary = !sufficientData
    ? insight
    : `PR size distribution across ${totalPrs} PRs: ${buckets
        .map((b) => `${b.bucket}: ${b.count}`)
        .join(', ')}. ${insight}`;

  return {
    sufficientData,
    totalPrs,
    medianLinesChanged,
    under200LinesShare,
    buckets,
    insight,
    accessibleSummary,
  };
}
