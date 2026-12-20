export type SnapshotMetricKey =
  | "score"
  | "totalCommits"
  | "totalPRs"
  | "totalIssues"
  | "totalReviews"
  | "totalStars"
  | "totalRepos"
  | "followers"
  | "streak"
  | "peakStreak"
  | "xp"
  | "rank";

export type MetricSnapshotValues = Record<SnapshotMetricKey, number>;

export interface UserMetricSnapshotRecord extends MetricSnapshotValues {
  id: string;
  userId: string;
  snapshotDay: string;
  version: number;
  capturedAt: string;
}

export interface MetricDeltaEntry {
  current: number;
  baseline: number;
  delta: number;
  percentChange: number | null;
}

export interface SnapshotComparisonResponse {
  enabled: boolean;
  hasCapturedToday: boolean;
  periodDays: number;
  baselineSnapshot: UserMetricSnapshotRecord | null;
  latestSnapshot: UserMetricSnapshotRecord | null;
  currentMetrics: MetricSnapshotValues;
  deltas: Record<SnapshotMetricKey, MetricDeltaEntry>;
  series: UserMetricSnapshotRecord[];
}

export interface SnapshotMetricMeta {
  key: SnapshotMetricKey;
  label: string;
  lowerIsBetter?: boolean;
  prefix?: string;
  suffix?: string;
}

export const SNAPSHOT_PERIOD_OPTIONS = [
  { label: "7 Days", days: 7 },
  { label: "30 Days", days: 30 },
  { label: "90 Days", days: 90 },
  { label: "1 Year", days: 365 },
] as const;

export const SNAPSHOT_METRIC_META: SnapshotMetricMeta[] = [
  { key: "score", label: "Overall Score" },
  { key: "totalCommits", label: "Commits" },
  { key: "totalPRs", label: "Pull Requests" },
  { key: "totalReviews", label: "Reviews" },
  { key: "totalStars", label: "Stars Earned" },
  { key: "xp", label: "XP" },
  { key: "streak", label: "Current Streak", suffix: "d" },
  { key: "rank", label: "Rank", lowerIsBetter: true, prefix: "#" },
  { key: "totalIssues", label: "Issues" },
  { key: "totalRepos", label: "Repositories" },
  { key: "followers", label: "Followers" },
  { key: "peakStreak", label: "Peak Streak", suffix: "d" },
];

export const TREND_CHART_METRICS: SnapshotMetricMeta[] = SNAPSHOT_METRIC_META.slice(0, 8);

export function computeSnapshotMetricDeltas(
  current: MetricSnapshotValues,
  baseline: MetricSnapshotValues,
): Record<SnapshotMetricKey, MetricDeltaEntry> {
  const result = {} as Record<SnapshotMetricKey, MetricDeltaEntry>;
  for (const meta of SNAPSHOT_METRIC_META) {
    const curVal = Number.isFinite(current[meta.key]) ? current[meta.key] : 0;
    const baseVal = Number.isFinite(baseline[meta.key]) ? baseline[meta.key] : 0;
    const delta = Number((curVal - baseVal).toFixed(2));
    const percentChange =
      baseVal !== 0
        ? Number((((curVal - baseVal) / Math.abs(baseVal)) * 100).toFixed(1))
        : null;
    result[meta.key] = {
      current: curVal,
      baseline: baseVal,
      delta,
      percentChange,
    };
  }
  return result;
}

export function formatSnapshotMetricValue(
  value: number,
  meta: Pick<SnapshotMetricMeta, "prefix" | "suffix">,
): string {
  const formatted = Number.isInteger(value)
    ? value.toLocaleString("en-US")
    : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return `${meta.prefix ?? ""}${formatted}${meta.suffix ?? ""}`;
}

export function formatSnapshotDelta(
  entry: MetricDeltaEntry,
  meta: Pick<SnapshotMetricMeta, "lowerIsBetter" | "suffix">,
): {
  deltaText: string;
  percentText: string | null;
  direction: "up" | "down" | "flat";
  isImprovement: boolean;
} {
  const { delta, percentChange } = entry;
  if (delta === 0) {
    return {
      deltaText: "No change",
      percentText: "0%",
      direction: "flat",
      isImprovement: false,
    };
  }

  const sign = delta > 0 ? "+" : "";
  const suffix = meta.suffix ?? "";
  const deltaText = `${sign}${Number.isInteger(delta) ? delta.toLocaleString("en-US") : delta}${suffix}`;
  const percentText =
    percentChange === null
      ? null
      : `${percentChange > 0 ? "+" : ""}${percentChange}%`;

  const direction = delta > 0 ? "up" : "down";
  // For rank, lower numeric rank is better (rank #25 -> #10 means delta = -15).
  const isImprovement = meta.lowerIsBetter ? delta < 0 : delta > 0;

  return {
    deltaText,
    percentText,
    direction,
    isImprovement,
  };
}
