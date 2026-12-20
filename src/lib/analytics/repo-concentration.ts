export const MIN_CONCENTRATION_CONTRIBUTIONS = 10;
export const SPECIALIST_THRESHOLD = 0.6;
export const BALANCED_THRESHOLD = 0.25;

export type ConcentrationLabel = "Specialist" | "Balanced" | "Explorer";

export interface ConcentrationThresholdDoc {
  label: ConcentrationLabel;
  minScore: number;
  rangeText: string;
  description: string;
}

export const CONCENTRATION_THRESHOLD_DOCS: readonly ConcentrationThresholdDoc[] = [
  {
    label: "Specialist",
    minScore: SPECIALIST_THRESHOLD,
    rangeText: ">= 0.60 (60%+)",
    description:
      "Most recent contributions are concentrated in one dominant repository.",
  },
  {
    label: "Balanced",
    minScore: BALANCED_THRESHOLD,
    rangeText: "0.25 – 0.59 (25%–59%)",
    description:
      "Contributions focus on a few core repositories alongside secondary projects.",
  },
  {
    label: "Explorer",
    minScore: 0,
    rangeText: "< 0.25 (0%–24%)",
    description:
      "Contributions are spread broadly across many different repositories.",
  },
] as const;

export const CONCENTRATION_FORMULA_SUMMARY =
  "Normalized HHI: H* = (Σ(sᵢ²) − 1/N) / (1 − 1/N), where sᵢ is repo i's share of total contributions across N active repositories (H* = 1.0 when N = 1).";

export interface ConcentrationRepoInput {
  name: string;
  fullName?: string;
  contributions?: number | null;
  commits?: number | null;
  commitsCount?: number | null;
  pullRequests?: number | null;
  issues?: number | null;
}

export interface RepositoryShareItem {
  name: string;
  fullName: string;
  contributions: number;
  sharePercent: number;
}

export interface RepositoryConcentrationResult {
  hasSufficientData: boolean;
  minimumRequired: number;
  totalContributions: number;
  activeRepositories: number;
  /** Normalized concentration index in [0, 1], null when below minimum contributions. */
  normalizedScore: number | null;
  /** Integer percentage representation 0..100, null when below minimum contributions. */
  percentScore: number | null;
  label: ConcentrationLabel | null;
  labelDescription: string | null;
  topRepositories: RepositoryShareItem[];
}

function resolveRepoContributionCount(repo: ConcentrationRepoInput): number {
  if (
    typeof repo.contributions === "number" &&
    Number.isFinite(repo.contributions)
  ) {
    return Math.max(0, Math.floor(repo.contributions));
  }
  const commits = Math.max(
    0,
    Math.floor(Number(repo.commitsCount ?? repo.commits ?? 0) || 0),
  );
  const prs = Math.max(0, Math.floor(Number(repo.pullRequests ?? 0) || 0));
  const issues = Math.max(0, Math.floor(Number(repo.issues ?? 0) || 0));
  return commits + prs + issues;
}

export function classifyConcentrationLabel(
  normalizedScore: number,
): ConcentrationThresholdDoc {
  if (normalizedScore >= SPECIALIST_THRESHOLD) {
    return CONCENTRATION_THRESHOLD_DOCS[0];
  }
  if (normalizedScore >= BALANCED_THRESHOLD) {
    return CONCENTRATION_THRESHOLD_DOCS[1];
  }
  return CONCENTRATION_THRESHOLD_DOCS[2];
}

/**
 * Computes a deterministic, normalized concentration index (HHI*) across repositories
 * and returns top repositories with their percentage share of contributions.
 */
export function computeRepositoryConcentration(
  repos: ConcentrationRepoInput[],
  options: { topLimit?: number; minContributions?: number } = {},
): RepositoryConcentrationResult {
  const topLimit = Math.max(1, Math.floor(options.topLimit ?? 5));
  const minContributions = Math.max(
    1,
    Math.floor(options.minContributions ?? MIN_CONCENTRATION_CONTRIBUTIONS),
  );

  // Merge duplicate repository names case-insensitively for deterministic results
  const merged = new Map<
    string,
    { name: string; fullName: string; contributions: number }
  >();

  for (const repo of Array.isArray(repos) ? repos : []) {
    const rawName = (repo?.name || repo?.fullName || "").trim();
    if (!rawName) continue;
    const count = resolveRepoContributionCount(repo);
    if (count <= 0) continue;

    const key = (repo.fullName || rawName).trim().toLowerCase();
    const existing = merged.get(key);
    if (existing) {
      existing.contributions += count;
    } else {
      merged.set(key, {
        name: rawName,
        fullName: (repo.fullName || rawName).trim(),
        contributions: count,
      });
    }
  }

  const activeList = Array.from(merged.values()).sort((a, b) => {
    if (b.contributions !== a.contributions) {
      return b.contributions - a.contributions;
    }
    return a.name.localeCompare(b.name);
  });

  const totalContributions = activeList.reduce(
    (sum, item) => sum + item.contributions,
    0,
  );
  const activeRepositories = activeList.length;

  const topRepositories: RepositoryShareItem[] = activeList
    .slice(0, topLimit)
    .map((item) => ({
      name: item.name,
      fullName: item.fullName,
      contributions: item.contributions,
      sharePercent:
        totalContributions > 0
          ? Math.round((item.contributions / totalContributions) * 1000) / 10
          : 0,
    }));

  if (totalContributions < minContributions || activeRepositories === 0) {
    return {
      hasSufficientData: false,
      minimumRequired: minContributions,
      totalContributions,
      activeRepositories,
      normalizedScore: null,
      percentScore: null,
      label: null,
      labelDescription: null,
      topRepositories,
    };
  }

  let hhi = 0;
  for (const item of activeList) {
    const share = item.contributions / totalContributions;
    hhi += share * share;
  }

  const rawNormalized =
    activeRepositories === 1
      ? 1
      : (hhi - 1 / activeRepositories) / (1 - 1 / activeRepositories);

  const clamped = Math.max(0, Math.min(1, rawNormalized));
  const normalizedScore = Math.round(clamped * 1000) / 1000;
  const percentScore = Math.round(clamped * 100);
  const thresholdDoc = classifyConcentrationLabel(normalizedScore);

  return {
    hasSufficientData: true,
    minimumRequired: minContributions,
    totalContributions,
    activeRepositories,
    normalizedScore,
    percentScore,
    label: thresholdDoc.label,
    labelDescription: thresholdDoc.description,
    topRepositories,
  };
}
