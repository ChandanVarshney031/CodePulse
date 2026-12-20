export interface UnderdogBonusConfig {
  levelGapThreshold: number;
  multiplier: number;
  maxBonusXp: number;
}

export const DEFAULT_UNDERDOG_LEVEL_THRESHOLD = 5;
export const DEFAULT_UNDERDOG_MULTIPLIER = 1.5;
export const DEFAULT_UNDERDOG_MAX_BONUS_XP = 150;

export interface ConfigLookup {
  get<T = string>(key: string): T | undefined;
}

function parsePositiveNumber(
  raw: unknown,
  fallback: number,
  options: { min?: number; integer?: boolean } = {},
): number {
  const num = Number(raw);
  const min = options.min ?? 0;
  if (!Number.isFinite(num) || num < min) {
    return fallback;
  }
  return options.integer ? Math.floor(num) : num;
}

export function resolveUnderdogBonusConfig(
  configLookup?: ConfigLookup,
  overrides?: Partial<UnderdogBonusConfig>,
): UnderdogBonusConfig {
  const rawThreshold =
    overrides?.levelGapThreshold ??
    configLookup?.get<string>('BATTLE_UNDERDOG_LEVEL_THRESHOLD') ??
    process.env.BATTLE_UNDERDOG_LEVEL_THRESHOLD;
  const rawMultiplier =
    overrides?.multiplier ??
    configLookup?.get<string>('BATTLE_UNDERDOG_MULTIPLIER') ??
    process.env.BATTLE_UNDERDOG_MULTIPLIER;
  const rawMaxBonus =
    overrides?.maxBonusXp ??
    configLookup?.get<string>('BATTLE_UNDERDOG_MAX_BONUS_XP') ??
    process.env.BATTLE_UNDERDOG_MAX_BONUS_XP;

  return {
    levelGapThreshold: parsePositiveNumber(
      rawThreshold,
      DEFAULT_UNDERDOG_LEVEL_THRESHOLD,
      { min: 1, integer: true },
    ),
    multiplier: parsePositiveNumber(
      rawMultiplier,
      DEFAULT_UNDERDOG_MULTIPLIER,
      { min: 1 },
    ),
    maxBonusXp: parsePositiveNumber(
      rawMaxBonus,
      DEFAULT_UNDERDOG_MAX_BONUS_XP,
      { min: 0, integer: true },
    ),
  };
}

export interface UnderdogBonusCalculation {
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

/**
 * Computes the underdog bonus XP for a battle victory.
 * Bonus applies ONLY when the winner has a strictly lower level than the loser
 * AND (loserLevel - winnerLevel) > threshold.
 */
export function calculateUnderdogBonus(params: {
  baseXp: number;
  winnerLevel: number;
  loserLevel: number;
  config?: Partial<UnderdogBonusConfig>;
  configLookup?: ConfigLookup;
}): UnderdogBonusCalculation {
  const cfg = resolveUnderdogBonusConfig(params.configLookup, params.config);
  const baseXp = Math.max(0, Math.round(params.baseXp));
  const winnerLevel = Math.max(1, Math.floor(params.winnerLevel || 1));
  const loserLevel = Math.max(1, Math.floor(params.loserLevel || 1));
  const levelGap = Math.max(0, loserLevel - winnerLevel);

  const isLowerLevelWinner = loserLevel > winnerLevel;
  const exceedsThreshold = levelGap > cfg.levelGapThreshold;

  if (!isLowerLevelWinner || !exceedsThreshold || baseXp <= 0 || cfg.multiplier <= 1) {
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

  const bonusFraction = cfg.multiplier - 1;
  const uncappedBonusXp = Math.round(baseXp * bonusFraction);
  const bonusXp = Math.min(cfg.maxBonusXp, uncappedBonusXp);
  const capped = uncappedBonusXp > cfg.maxBonusXp;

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
    capped,
  };
}

export interface UnderdogPreview {
  eligible: boolean;
  underdogSide: 'player1' | 'player2' | null;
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

/**
 * Evaluates pre-battle underdog bonus eligibility regardless of which participant
 * has the lower level.
 */
export function evaluatePreBattleUnderdogPreview(params: {
  player1Level: number;
  player2Level: number;
  baseXp?: number;
  config?: Partial<UnderdogBonusConfig>;
  configLookup?: ConfigLookup;
}): UnderdogPreview {
  const p1Level = Math.max(1, Math.floor(params.player1Level || 1));
  const p2Level = Math.max(1, Math.floor(params.player2Level || 1));
  const baseXp = Math.max(0, Math.round(params.baseXp ?? 150));

  if (p1Level === p2Level) {
    const cfg = resolveUnderdogBonusConfig(params.configLookup, params.config);
    return {
      eligible: false,
      underdogSide: null,
      player1Level: p1Level,
      player2Level: p2Level,
      levelGap: 0,
      threshold: cfg.levelGapThreshold,
      multiplier: 1,
      baseXp,
      potentialBonusXp: 0,
      potentialTotalXp: baseXp,
      capped: false,
    };
  }

  const underdogSide: 'player1' | 'player2' =
    p1Level < p2Level ? 'player1' : 'player2';
  const lowLevel = Math.min(p1Level, p2Level);
  const highLevel = Math.max(p1Level, p2Level);

  const calc = calculateUnderdogBonus({
    baseXp,
    winnerLevel: lowLevel,
    loserLevel: highLevel,
    config: params.config,
    configLookup: params.configLookup,
  });

  return {
    eligible: calc.applied,
    underdogSide: calc.applied ? underdogSide : null,
    player1Level: p1Level,
    player2Level: p2Level,
    levelGap: highLevel - lowLevel,
    threshold: calc.threshold,
    multiplier: calc.multiplier,
    baseXp,
    potentialBonusXp: calc.bonusXp,
    potentialTotalXp: calc.totalXp,
    capped: calc.capped,
  };
}
