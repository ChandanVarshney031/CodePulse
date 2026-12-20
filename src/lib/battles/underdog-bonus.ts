export interface UnderdogBonusConfig {
  levelGapThreshold: number;
  multiplier: number;
  maxBonusXp: number;
}

export const DEFAULT_UNDERDOG_LEVEL_THRESHOLD = 5;
export const DEFAULT_UNDERDOG_MULTIPLIER = 1.5;
export const DEFAULT_UNDERDOG_MAX_BONUS_XP = 150;
export const DEFAULT_BATTLE_BASE_WIN_XP = 150;

export interface UnderdogBonusResult {
  applied: boolean;
  winnerLevel: number;
  loserLevel: number;
  levelGap: number;
  threshold: number;
  multiplier: number;
  baseXp: number;
  uncappedBonusXp: number;
  bonusXp: number;
  totalXp: number;
  capped: boolean;
}

export interface PreBattleUnderdogPreview {
  eligible: boolean;
  underdogSide: "player1" | "player2" | null;
  player1Level: number;
  player2Level: number;
  levelGap: number;
  threshold: number;
  multiplier: number;
  baseXp: number;
  potentialBonusXp: number;
  potentialTotalXp: number;
  capped: boolean;
}

export function resolveFrontendUnderdogConfig(
  overrides?: Partial<UnderdogBonusConfig>,
): UnderdogBonusConfig {
  const envThreshold = Number(process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_THRESHOLD);
  const envMult = Number(process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MULTIPLIER);
  const envCap = Number(process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MAX_BONUS_XP);

  const threshold =
    typeof overrides?.levelGapThreshold === "number" &&
    Number.isFinite(overrides.levelGapThreshold) &&
    overrides.levelGapThreshold >= 1
      ? Math.floor(overrides.levelGapThreshold)
      : Number.isFinite(envThreshold) && envThreshold >= 1
        ? Math.floor(envThreshold)
        : DEFAULT_UNDERDOG_LEVEL_THRESHOLD;

  const multiplier =
    typeof overrides?.multiplier === "number" &&
    Number.isFinite(overrides.multiplier) &&
    overrides.multiplier >= 1
      ? overrides.multiplier
      : Number.isFinite(envMult) && envMult >= 1
        ? envMult
        : DEFAULT_UNDERDOG_MULTIPLIER;

  const maxBonusXp =
    typeof overrides?.maxBonusXp === "number" &&
    Number.isFinite(overrides.maxBonusXp) &&
    overrides.maxBonusXp >= 0
      ? Math.floor(overrides.maxBonusXp)
      : Number.isFinite(envCap) && envCap >= 0
        ? Math.floor(envCap)
        : DEFAULT_UNDERDOG_MAX_BONUS_XP;

  return { levelGapThreshold: threshold, multiplier, maxBonusXp };
}

/**
 * Estimates a CodePulse developer level from an explicit level field or
 * GitHub/Pulse score (0..100+ -> Lv 1..30) when backend rating rows aren't loaded.
 */
export function resolveBattlePlayerLevel(player: {
  level?: number | null;
  score?: number | null;
} | null | undefined): number {
  if (typeof player?.level === "number" && Number.isFinite(player.level) && player.level >= 1) {
    return Math.floor(player.level);
  }
  const score = typeof player?.score === "number" && Number.isFinite(player.score)
    ? Math.max(0, player.score)
    : 0;
  if (score <= 0) return 1;
  if (score <= 100) {
    return Math.max(1, Math.min(25, Math.floor(score / 4) + 1));
  }
  return Math.max(1, Math.min(50, Math.floor(Math.sqrt(score / 10)) + 1));
}

export function calculateUnderdogBonus(params: {
  baseXp: number;
  winnerLevel: number;
  loserLevel: number;
  config?: Partial<UnderdogBonusConfig>;
}): UnderdogBonusResult {
  const cfg = resolveFrontendUnderdogConfig(params.config);
  const baseXp = Math.max(0, Math.round(params.baseXp));
  const winnerLevel = Math.max(1, Math.floor(params.winnerLevel || 1));
  const loserLevel = Math.max(1, Math.floor(params.loserLevel || 1));
  const levelGap = Math.max(0, loserLevel - winnerLevel);

  if (loserLevel <= winnerLevel || levelGap <= cfg.levelGapThreshold || baseXp <= 0 || cfg.multiplier <= 1) {
    return {
      applied: false,
      winnerLevel,
      loserLevel,
      levelGap,
      threshold: cfg.levelGapThreshold,
      multiplier: 1,
      baseXp,
      uncappedBonusXp: 0,
      bonusXp: 0,
      totalXp: baseXp,
      capped: false,
    };
  }

  const uncappedBonusXp = Math.round(baseXp * (cfg.multiplier - 1));
  const bonusXp = Math.min(cfg.maxBonusXp, uncappedBonusXp);

  return {
    applied: bonusXp > 0,
    winnerLevel,
    loserLevel,
    levelGap,
    threshold: cfg.levelGapThreshold,
    multiplier: cfg.multiplier,
    baseXp,
    uncappedBonusXp,
    bonusXp,
    totalXp: baseXp + bonusXp,
    capped: uncappedBonusXp > cfg.maxBonusXp,
  };
}

export function evaluatePreBattleUnderdogPreview(params: {
  player1Level: number;
  player2Level: number;
  baseXp?: number;
  config?: Partial<UnderdogBonusConfig>;
}): PreBattleUnderdogPreview {
  const p1 = Math.max(1, Math.floor(params.player1Level || 1));
  const p2 = Math.max(1, Math.floor(params.player2Level || 1));
  const baseXp = Math.max(0, Math.round(params.baseXp ?? DEFAULT_BATTLE_BASE_WIN_XP));
  const cfg = resolveFrontendUnderdogConfig(params.config);

  if (p1 === p2) {
    return {
      eligible: false,
      underdogSide: null,
      player1Level: p1,
      player2Level: p2,
      levelGap: 0,
      threshold: cfg.levelGapThreshold,
      multiplier: 1,
      baseXp,
      potentialBonusXp: 0,
      potentialTotalXp: baseXp,
      capped: false,
    };
  }

  const underdogSide: "player1" | "player2" = p1 < p2 ? "player1" : "player2";
  const calc = calculateUnderdogBonus({
    baseXp,
    winnerLevel: Math.min(p1, p2),
    loserLevel: Math.max(p1, p2),
    config: params.config,
  });

  return {
    eligible: calc.applied,
    underdogSide: calc.applied ? underdogSide : null,
    player1Level: p1,
    player2Level: p2,
    levelGap: Math.max(p1, p2) - Math.min(p1, p2),
    threshold: calc.threshold,
    multiplier: calc.multiplier,
    baseXp,
    potentialBonusXp: calc.bonusXp,
    potentialTotalXp: calc.totalXp,
    capped: calc.capped,
  };
}
