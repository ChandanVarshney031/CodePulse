export type BadgeTier = "BRONZE" | "SILVER" | "GOLD" | "DIAMOND" | "LEGENDARY";

export interface PulseScoreInputs {
  totalCommits: number;
  totalPRs: number;
  totalStars: number;
  followers: number;
}

export type PulseScoreMetricKey = keyof PulseScoreInputs;

export interface PulseScoreFactorDefinition {
  key: PulseScoreMetricKey;
  label: string;
  weight: number;
  weightLabel: string;
  unitSingular: string;
  unitPlural: string;
}

/**
 * Single source of truth for Pulse Score metrics and weights.
 */
export const PULSE_SCORE_FACTORS: readonly PulseScoreFactorDefinition[] = [
  {
    key: "totalStars",
    label: "Repository Stars",
    weight: 1,
    weightLabel: "× 1.0",
    unitSingular: "star",
    unitPlural: "stars",
  },
  {
    key: "totalPRs",
    label: "Pull Requests",
    weight: 0.5,
    weightLabel: "× 0.5",
    unitSingular: "PR",
    unitPlural: "PRs",
  },
  {
    key: "followers",
    label: "Followers",
    weight: 0.5,
    weightLabel: "× 0.5",
    unitSingular: "follower",
    unitPlural: "followers",
  },
  {
    key: "totalCommits",
    label: "Total Commits",
    weight: 0.01,
    weightLabel: "× 0.01",
    unitSingular: "commit",
    unitPlural: "commits",
  },
] as const;

export const CLOSE_SCORE_THRESHOLD = 3;
export const CLOSE_METRIC_POINTS_THRESHOLD = 1;

export interface PulseScoreEvaluation {
  score: number;
  personaTitle: "Weekend Warrior" | "Consistent Coder" | "Open Source Hero";
  rankTitle: string;
  percentile: number;
  tier: BadgeTier;
}

export interface ScoreContributor {
  key: PulseScoreMetricKey;
  label: string;
  weight: number;
  weightLabel: string;
  value1: number;
  value2: number;
  points1: number;
  points2: number;
  signedPointDiff: number;
  absPointDiff: number;
  leader: "first" | "second" | "tie";
  leaderUsername: string | null;
  sentence: string;
}

export type ScoreComparisonOutcome = "tied" | "close" | "decisive";

export interface ScoreDifferenceBreakdown {
  firstUsername: string;
  secondUsername: string;
  firstScore: number;
  secondScore: number;
  firstRawScore: number;
  secondRawScore: number;
  scoreGap: number;
  rawGap: number;
  outcome: ScoreComparisonOutcome;
  summary: string;
  topContributors: ScoreContributor[];
  allContributors: ScoreContributor[];
}

function nonNegativeMetric(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateRawPulseScore(inputs: PulseScoreInputs): number {
  let raw = 0;
  for (const factor of PULSE_SCORE_FACTORS) {
    raw += nonNegativeMetric(inputs[factor.key]) * factor.weight;
  }
  return roundTwo(raw);
}

export function calculatePulseScore(inputs: PulseScoreInputs): number {
  const raw = calculateRawPulseScore(inputs);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function evaluatePulseProfile(
  inputs: PulseScoreInputs,
): PulseScoreEvaluation {
  const score = calculatePulseScore(inputs);

  let personaTitle: PulseScoreEvaluation["personaTitle"] = "Weekend Warrior";
  if (score > 80) personaTitle = "Open Source Hero";
  else if (score > 50) personaTitle = "Consistent Coder";

  let rankTitle = "Top 50% Worldwide";
  let percentile = 50;
  if (score > 90) {
    rankTitle = "Top 0.1% Worldwide";
    percentile = 0.1;
  } else if (score > 75) {
    rankTitle = "Top 1% Worldwide";
    percentile = 1;
  } else if (score > 60) {
    rankTitle = "Top 5% Worldwide";
    percentile = 5;
  } else if (score > 40) {
    rankTitle = "Top 15% Worldwide";
    percentile = 15;
  } else if (score > 25) {
    rankTitle = "Top 30% Worldwide";
    percentile = 30;
  }

  let tier: BadgeTier = "BRONZE";
  if (score >= 90) tier = "LEGENDARY";
  else if (score >= 75) tier = "DIAMOND";
  else if (score >= 50) tier = "GOLD";
  else if (score >= 25) tier = "SILVER";

  return { score, personaTitle, rankTitle, percentile, tier };
}

export interface ComparableScoreDeveloper {
  username: string;
  score?: number;
  stats: PulseScoreInputs;
}

function formatPoints(value: number): string {
  const rounded = roundTwo(value);
  return Number.isInteger(rounded)
    ? `${rounded}`
    : rounded.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function formatContributorSentence(params: {
  factor: PulseScoreFactorDefinition;
  firstUsername: string;
  secondUsername: string;
  value1: number;
  value2: number;
  absPointDiff: number;
  leader: "first" | "second" | "tie";
  leaderUsername: string | null;
}): string {
  const {
    factor,
    firstUsername,
    secondUsername,
    value1,
    value2,
    absPointDiff,
    leader,
    leaderUsername,
  } = params;

  const v1Text = value1.toLocaleString("en-US");
  const v2Text = value2.toLocaleString("en-US");

  if (leader === "tie" || absPointDiff === 0) {
    return `@${firstUsername} and @${secondUsername} are tied on ${factor.label} (${v1Text} each, ${factor.weightLabel}), adding 0 pts to the score difference.`;
  }

  const trailerUsername =
    leader === "first" ? secondUsername : firstUsername;
  const rawDiff = Math.abs(value1 - value2).toLocaleString("en-US");
  const ptsText = formatPoints(absPointDiff);

  if (absPointDiff <= CLOSE_METRIC_POINTS_THRESHOLD) {
    return `@${firstUsername} (${v1Text}) and @${secondUsername} (${v2Text}) are nearly even on ${factor.label} (weight ${factor.weight}), separated by ${ptsText} weighted pt.`;
  }

  return `@${leaderUsername} leads @${trailerUsername} in ${factor.label} by ${rawDiff} (${v1Text} vs ${v2Text} at weight ${factor.weight}), contributing +${ptsText} weighted pts to the gap.`;
}

/**
 * Ranks the Pulse Score factors contributing to the score difference between two developers
 * and returns the top three contributors with neutral wording for ties and close results.
 */
export function explainScoreDifference(
  first: ComparableScoreDeveloper,
  second: ComparableScoreDeveloper,
  topCount = 3,
): ScoreDifferenceBreakdown {
  const firstRawScore = calculateRawPulseScore(first.stats);
  const secondRawScore = calculateRawPulseScore(second.stats);
  const firstScore =
    typeof first.score === "number" && Number.isFinite(first.score)
      ? first.score
      : calculatePulseScore(first.stats);
  const secondScore =
    typeof second.score === "number" && Number.isFinite(second.score)
      ? second.score
      : calculatePulseScore(second.stats);

  const scoreGap = Math.abs(firstScore - secondScore);
  const rawGap = roundTwo(Math.abs(firstRawScore - secondRawScore));

  const contributors: ScoreContributor[] = PULSE_SCORE_FACTORS.map((factor) => {
    const value1 = nonNegativeMetric(first.stats[factor.key]);
    const value2 = nonNegativeMetric(second.stats[factor.key]);
    const points1 = roundTwo(value1 * factor.weight);
    const points2 = roundTwo(value2 * factor.weight);
    const signedPointDiff = roundTwo(points1 - points2);
    const absPointDiff = Math.abs(signedPointDiff);
    const leader: ScoreContributor["leader"] =
      signedPointDiff > 0 ? "first" : signedPointDiff < 0 ? "second" : "tie";
    const leaderUsername =
      leader === "first"
        ? first.username
        : leader === "second"
          ? second.username
          : null;

    return {
      key: factor.key,
      label: factor.label,
      weight: factor.weight,
      weightLabel: factor.weightLabel,
      value1,
      value2,
      points1,
      points2,
      signedPointDiff,
      absPointDiff,
      leader,
      leaderUsername,
      sentence: formatContributorSentence({
        factor,
        firstUsername: first.username,
        secondUsername: second.username,
        value1,
        value2,
        absPointDiff,
        leader,
        leaderUsername,
      }),
    };
  });

  const sorted = [...contributors].sort((a, b) => {
    if (b.absPointDiff !== a.absPointDiff) {
      return b.absPointDiff - a.absPointDiff;
    }
    if (b.weight !== a.weight) {
      return b.weight - a.weight;
    }
    return b.points1 + b.points2 - (a.points1 + a.points2);
  });

  let outcome: ScoreComparisonOutcome = "decisive";
  let summary: string;

  if (scoreGap === 0) {
    outcome = "tied";
    if (rawGap === 0) {
      summary = `Pulse Score tie: @${first.username} and @${second.username} are evenly matched at ${firstScore} pts across all weighted metrics.`;
    } else if (rawGap <= CLOSE_SCORE_THRESHOLD) {
      summary = `Pulse Score tie at ${firstScore} pts: @${first.username} and @${second.username} are separated by ${formatPoints(rawGap)} uncapped weighted pts.`;
    } else {
      const rawLeader =
        firstRawScore >= secondRawScore ? first.username : second.username;
      summary = `Both @${first.username} and @${second.username} reached ${firstScore} pts; uncapped weighted metrics differ by ${formatPoints(rawGap)} pts (higher raw total for @${rawLeader}).`;
    }
  } else if (scoreGap <= CLOSE_SCORE_THRESHOLD) {
    outcome = "close";
    summary = `Very close result: @${first.username} (${firstScore} pts) and @${second.username} (${secondScore} pts) are within ${scoreGap} pt${scoreGap === 1 ? "" : "s"}.`;
  } else {
    const scoreLeader =
      firstScore >= secondScore ? first.username : second.username;
    const scoreTrailer =
      firstScore >= secondScore ? second.username : first.username;
    const high = Math.max(firstScore, secondScore);
    const low = Math.min(firstScore, secondScore);
    summary = `@${scoreLeader} holds a ${scoreGap}-pt Pulse Score edge over @${scoreTrailer} (${high} vs ${low} pts), led by the top weighted contributors below.`;
  }

  return {
    firstUsername: first.username,
    secondUsername: second.username,
    firstScore,
    secondScore,
    firstRawScore,
    secondRawScore,
    scoreGap,
    rawGap,
    outcome,
    summary,
    topContributors: sorted.slice(0, Math.max(1, topCount)),
    allContributors: sorted,
  };
}
