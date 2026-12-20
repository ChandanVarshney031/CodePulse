import { ConfigService } from '@nestjs/config';
import { BattlesService } from './battles.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DEFAULT_UNDERDOG_LEVEL_THRESHOLD,
  DEFAULT_UNDERDOG_MAX_BONUS_XP,
  DEFAULT_UNDERDOG_MULTIPLIER,
  calculateUnderdogBonus,
  evaluatePreBattleUnderdogPreview,
} from './underdog-bonus';

describe('Underdog Battle Bonus XP (#8720)', () => {
  const origThreshold = process.env.BATTLE_UNDERDOG_LEVEL_THRESHOLD;
  const origMult = process.env.BATTLE_UNDERDOG_MULTIPLIER;
  const origCap = process.env.BATTLE_UNDERDOG_MAX_BONUS_XP;

  afterEach(() => {
    if (origThreshold !== undefined) process.env.BATTLE_UNDERDOG_LEVEL_THRESHOLD = origThreshold;
    else delete process.env.BATTLE_UNDERDOG_LEVEL_THRESHOLD;
    if (origMult !== undefined) process.env.BATTLE_UNDERDOG_MULTIPLIER = origMult;
    else delete process.env.BATTLE_UNDERDOG_MULTIPLIER;
    if (origCap !== undefined) process.env.BATTLE_UNDERDOG_MAX_BONUS_XP = origCap;
    else delete process.env.BATTLE_UNDERDOG_MAX_BONUS_XP;
  });

  it('enforces exact boundary level gaps: gap <= threshold yields 0 bonus, gap == threshold + 1 triggers bonus', () => {
    // At default threshold = 5:
    // Equal levels (gap = 0)
    const equal = calculateUnderdogBonus({ baseXp: 150, winnerLevel: 10, loserLevel: 10 });
    expect(equal.applied).toBe(false);
    expect(equal.bonusXp).toBe(0);
    expect(equal.totalXp).toBe(150);

    // Exactly at threshold (gap = 5): 10 vs 15 -> NOT strictly above threshold
    const atBoundary = calculateUnderdogBonus({ baseXp: 150, winnerLevel: 10, loserLevel: 15 });
    expect(atBoundary.levelGap).toBe(DEFAULT_UNDERDOG_LEVEL_THRESHOLD);
    expect(atBoundary.applied).toBe(false);
    expect(atBoundary.bonusXp).toBe(0);
    expect(atBoundary.totalXp).toBe(150);

    // Strictly above threshold (gap = 6): 10 vs 16 -> bonus applied (150 * 0.5 = 75)
    const aboveBoundary = calculateUnderdogBonus({ baseXp: 150, winnerLevel: 10, loserLevel: 16 });
    expect(aboveBoundary.levelGap).toBe(DEFAULT_UNDERDOG_LEVEL_THRESHOLD + 1);
    expect(aboveBoundary.applied).toBe(true);
    expect(aboveBoundary.multiplier).toBe(DEFAULT_UNDERDOG_MULTIPLIER);
    expect(aboveBoundary.bonusXp).toBe(75);
    expect(aboveBoundary.totalXp).toBe(225);
    expect(aboveBoundary.capped).toBe(false);
  });

  it('never awards bonus XP when the higher-level player wins', () => {
    const higherWinner = calculateUnderdogBonus({
      baseXp: 150,
      winnerLevel: 25,
      loserLevel: 5,
    });
    expect(higherWinner.applied).toBe(false);
    expect(higherWinner.bonusXp).toBe(0);
    expect(higherWinner.totalXp).toBe(150);
  });

  it('respects configurable threshold, multiplier, and maximum bonus XP cap', () => {
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'BATTLE_UNDERDOG_LEVEL_THRESHOLD') return '3';
        if (key === 'BATTLE_UNDERDOG_MULTIPLIER') return '2.5'; // +150% -> 225 uncapped on 150
        if (key === 'BATTLE_UNDERDOG_MAX_BONUS_XP') return '120';
        return undefined;
      }),
    } as unknown as ConfigService;

    // Boundary gap = 3 -> no bonus
    const boundary = calculateUnderdogBonus({
      baseXp: 150,
      winnerLevel: 4,
      loserLevel: 7,
      configLookup: configService,
    });
    expect(boundary.applied).toBe(false);
    expect(boundary.bonusXp).toBe(0);

    // Gap = 4 > 3 -> uncapped bonus = round(150 * 1.5) = 225, clamped to cap 120
    const capped = calculateUnderdogBonus({
      baseXp: 150,
      winnerLevel: 4,
      loserLevel: 8,
      configLookup: configService,
    });
    expect(capped.applied).toBe(true);
    expect(capped.uncappedBonusXp).toBe(225);
    expect(capped.bonusXp).toBe(120);
    expect(capped.totalXp).toBe(270);
    expect(capped.capped).toBe(true);

    // Default cap check (150 max) when multiplier would exceed cap
    const defaultCap = calculateUnderdogBonus({
      baseXp: 500,
      winnerLevel: 2,
      loserLevel: 20,
    });
    expect(defaultCap.uncappedBonusXp).toBe(250);
    expect(defaultCap.bonusXp).toBe(DEFAULT_UNDERDOG_MAX_BONUS_XP);
    expect(defaultCap.capped).toBe(true);
  });

  it('identifies the underdog side accurately for pre-battle previews', () => {
    const previewP1 = evaluatePreBattleUnderdogPreview({
      player1Level: 3,
      player2Level: 12,
      baseXp: 150,
    });
    expect(previewP1.eligible).toBe(true);
    expect(previewP1.underdogSide).toBe('player1');
    expect(previewP1.potentialBonusXp).toBe(75);
    expect(previewP1.potentialTotalXp).toBe(225);

    const previewNone = evaluatePreBattleUnderdogPreview({
      player1Level: 10,
      player2Level: 14,
      baseXp: 150,
    });
    expect(previewNone.eligible).toBe(false);
    expect(previewNone.underdogSide).toBeNull();
    expect(previewNone.potentialBonusXp).toBe(0);
  });

  it('records base XP (BATTLE_WIN) and underdog bonus XP (BATTLE_UNDERDOG_BONUS) as separate ledger entries', async () => {
    const mockXpService = {
      addXp: jest.fn().mockResolvedValue({}),
    };

    const mockTx = {
      battleRating: { upsert: jest.fn() },
      badge: { upsert: jest.fn() },
      userBadge: { createMany: jest.fn() },
      activity: { create: jest.fn(), createMany: jest.fn() },
      developerRating: { upsert: jest.fn() },
      notification: { createMany: jest.fn() },
      battle: {
        update: jest.fn().mockResolvedValue({
          id: 'battle-ud-1',
          status: 'COMPLETED',
          winnerId: 'underdog-user',
        }),
      },
    };

    const mockPrisma: any = {
      battle: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'battle-ud-1',
          challengerId: 'underdog-user',
          opponentId: 'titan-user',
          status: 'ACTIVE',
          flaggedForPlagiarism: false,
          similarityScore: 0,
          challenger: { username: 'rookie' },
          opponent: { username: 'titan' },
        }),
      },
      developerRating: {
        findUnique: jest.fn().mockImplementation(async ({ where }: any) => {
          if (where.userId === 'underdog-user') return { userId: 'underdog-user', level: 4, xp: 900 };
          return { userId: 'titan-user', level: 15, xp: 19600 };
        }),
      },
      battleRating: {
        findUnique: jest.fn().mockResolvedValue({ elo: 1200, placementMatchesRemaining: 0 }),
      },
      $transaction: jest.fn().mockImplementation((cb: any) => cb(mockTx)),
    };

    const service = new BattlesService(
      mockPrisma as PrismaService,
      undefined,
      mockXpService as any,
    );

    const result = (await service.updateBattleStatus('battle-ud-1', {
      status: 'COMPLETED' as any,
      winnerId: 'underdog-user',
    })) as any;

    expect(result.underdogBonus).toMatchObject({
      applied: true,
      winnerLevel: 4,
      loserLevel: 15,
      levelGap: 11,
      baseXp: 150,
      bonusXp: 75,
      totalXp: 225,
    });

    // Three separate ledger calls: base BATTLE_WIN, separate BATTLE_UNDERDOG_BONUS, loser BATTLE_PARTICIPATION
    expect(mockXpService.addXp).toHaveBeenCalledTimes(3);
    expect(mockXpService.addXp).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        userId: 'underdog-user',
        amount: 150,
        source: 'BATTLE_WIN',
      }),
      expect.anything(),
    );
    expect(mockXpService.addXp).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        userId: 'underdog-user',
        amount: 75,
        source: 'BATTLE_UNDERDOG_BONUS',
      }),
      expect.anything(),
    );
    expect(mockXpService.addXp).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        userId: 'titan-user',
        amount: 25,
        source: 'BATTLE_PARTICIPATION',
      }),
      expect.anything(),
    );
  });
});
