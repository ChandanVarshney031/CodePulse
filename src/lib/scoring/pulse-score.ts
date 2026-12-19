export type BadgeTier = "BRONZE" | "SILVER" | "GOLD" | "DIAMOND" | "LEGENDARY";

export interface PulseScoreInputs {
  totalCommits: number;
  totalPRs: number;
  totalStars: number;
  followers: number;
}

export interface PulseScoreEvaluation {
  score: number;
  personaTitle: "Weekend Warrior" | "Consistent Coder" | "Open Source Hero";
  rankTitle: string;
  percentile: number;
  tier: BadgeTier;
}

export function calculatePulseScore(inputs: PulseScoreInputs): number {
  const raw =
    inputs.totalCommits * 0.01 +
    inputs.totalPRs * 0.5 +
    inputs.totalStars * 1 +
    inputs.followers * 0.5;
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
