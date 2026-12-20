import { afterEach, describe, expect, it } from "vitest";
import {
  calculateUnderdogBonus,
  evaluatePreBattleUnderdogPreview,
  resolveBattlePlayerLevel,
} from "./underdog-bonus";

describe("Frontend underdog battle bonus helper (#8720)", () => {
  const origThreshold = process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_THRESHOLD;
  const origMult = process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MULTIPLIER;
  const origCap = process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MAX_BONUS_XP;

  afterEach(() => {
    if (origThreshold !== undefined) process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_THRESHOLD = origThreshold;
    else delete process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_THRESHOLD;
    if (origMult !== undefined) process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MULTIPLIER = origMult;
    else delete process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MULTIPLIER;
    if (origCap !== undefined) process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MAX_BONUS_XP = origCap;
    else delete process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MAX_BONUS_XP;
  });

  it("enforces strict boundary level gap > threshold and bonus cap", () => {
    // Boundary: gap == 5 (threshold 5) -> not applied
    expect(
      calculateUnderdogBonus({ baseXp: 150, winnerLevel: 5, loserLevel: 10 }),
    ).toMatchObject({ applied: false, bonusXp: 0, totalXp: 150 });

    // Above boundary: gap == 6 -> applied (150 * 0.5 = 75)
    expect(
      calculateUnderdogBonus({ baseXp: 150, winnerLevel: 5, loserLevel: 11 }),
    ).toMatchObject({ applied: true, multiplier: 1.5, bonusXp: 75, totalXp: 225, capped: false });

    // Higher-level winner never receives bonus
    expect(
      calculateUnderdogBonus({ baseXp: 150, winnerLevel: 20, loserLevel: 5 }),
    ).toMatchObject({ applied: false, bonusXp: 0, totalXp: 150 });

    // Configurable threshold, multiplier, and cap
    process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_THRESHOLD = "3";
    process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MULTIPLIER = "3.0";
    process.env.NEXT_PUBLIC_BATTLE_UNDERDOG_MAX_BONUS_XP = "100";

    const capped = calculateUnderdogBonus({ baseXp: 150, winnerLevel: 4, loserLevel: 8 });
    expect(capped).toMatchObject({
      applied: true,
      uncappedBonusXp: 300,
      bonusXp: 100,
      totalXp: 250,
      capped: true,
    });
  });

  it("evaluates pre-battle previews and resolves levels cleanly", () => {
    expect(resolveBattlePlayerLevel({ level: 12, score: 10 })).toBe(12);
    expect(resolveBattlePlayerLevel({ score: 80 })).toBe(21);

    const preview = evaluatePreBattleUnderdogPreview({
      player1Level: 4,
      player2Level: 14,
    });
    expect(preview).toMatchObject({
      eligible: true,
      underdogSide: "player1",
      potentialBonusXp: 75,
      potentialTotalXp: 225,
    });
  });
});
