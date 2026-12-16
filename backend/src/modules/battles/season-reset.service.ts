import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BadgeTier, BattleSeason, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { publicSeasonRating, tierForElo } from './season-rating';

const SEASON_LENGTH_DAYS = 90;

export interface SeasonBattleRatingRecord {
  userId: string;
  elo: number;
  placementMatchesRemaining: number;
  seasonNumber: number;
  user: {
    username: string;
    avatar?: string | null;
  };
}

export interface SeasonLeaderboardEntry {
  rank: number | null;
  username: string;
  avatar: string | null | undefined;
  elo: number | null;
  tier: string | null;
  placementMatchesRemaining: number;
  seasonNumber: number;
}

interface SeasonResetTxAdapter {
  battleSeason: {
    findFirst(args: {
      orderBy: { number: 'desc' };
    }): Promise<BattleSeason | null>;
    create(args: {
      data: { number: number; startedAt: Date; endsAt: Date };
    }): Promise<BattleSeason>;
    update(args: {
      where: { number: number };
      data: { closedAt: Date };
    }): Promise<BattleSeason>;
  };
  battleRating: {
    findMany(args: {
      include: { user: { select: { username: boolean } } };
      orderBy: Array<{ elo?: 'desc'; userId?: 'asc' }>;
    }): Promise<SeasonBattleRatingRecord[]>;
  };
  seasonArchive: {
    createMany(args: {
      data: Array<{
        seasonNumber: number;
        playerId: string;
        username: string;
        finalElo: number;
        rank: number;
        tier: string;
      }>;
    }): Promise<{ count: number }>;
  };
  badge: {
    create(args: {
      data: {
        name: string;
        description: string;
        tier: BadgeTier;
        category: string;
      };
    }): Promise<{ id: string }>;
  };
  userBadge: {
    create(args: {
      data: { userId: string; badgeId: string };
    }): Promise<unknown>;
  };
  $executeRaw(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<unknown>;
}

interface SeasonResetPrismaAdapter {
  battleRating: {
    findMany(args: {
      include: { user: { select: { username: boolean; avatar: boolean } } };
      orderBy: Array<{ elo?: 'desc'; userId?: 'asc' }>;
    }): Promise<SeasonBattleRatingRecord[]>;
  };
  seasonArchive: {
    findMany(args: {
      where: { seasonNumber: number };
      orderBy: { rank: 'asc' };
    }): Promise<unknown[]>;
  };
  $transaction<T>(
    fn: (tx: SeasonResetTxAdapter) => Promise<T>,
    options?: { isolationLevel: Prisma.TransactionIsolationLevel },
  ): Promise<T>;
}

@Injectable()
export class SeasonResetService {
  constructor(private readonly prisma: PrismaService) {}

  private get db(): SeasonResetPrismaAdapter {
    return this.prisma as unknown as SeasonResetPrismaAdapter;
  }

  @Cron('0 0 * * *')
  async rolloverIfDue(now = new Date()) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.db.$transaction(
          async (tx: SeasonResetTxAdapter) => {
            let season = await tx.battleSeason.findFirst({
              orderBy: { number: 'desc' },
            });
            if (!season) {
              season = await tx.battleSeason.create({
                data: {
                  number: 1,
                  startedAt: now,
                  endsAt: new Date(
                    now.getTime() + SEASON_LENGTH_DAYS * 86400000,
                  ),
                },
              });
            }
            if (season.endsAt > now || season.closedAt) return season;

            const ratings = await tx.battleRating.findMany({
              include: { user: { select: { username: true } } },
              orderBy: [{ elo: 'desc' }, { userId: 'asc' }],
            });
            await tx.seasonArchive.createMany({
              data: ratings.map(
                (rating: SeasonBattleRatingRecord, index: number) => ({
                  seasonNumber: season.number,
                  playerId: rating.userId,
                  username: rating.user.username,
                  finalElo: rating.elo,
                  rank: index + 1,
                  tier: tierForElo(rating.elo),
                }),
              ),
            });

            for (const [index, rating] of ratings.slice(0, 3).entries()) {
              const badge = await tx.badge.create({
                data: {
                  name: `Season ${season.number} #${index + 1} Trophy`,
                  description: `Finished season ${season.number} in rank ${index + 1}`,
                  tier:
                    index === 0
                      ? BadgeTier.DIAMOND
                      : index === 1
                        ? BadgeTier.GOLD
                        : BadgeTier.SILVER,
                  category: 'seasonal-championship',
                },
              });
              await tx.userBadge.create({
                data: { userId: rating.userId, badgeId: badge.id },
              });
            }

            await tx.battleSeason.update({
              where: { number: season.number },
              data: { closedAt: now },
            });
            const next = await tx.battleSeason.create({
              data: {
                number: season.number + 1,
                startedAt: season.endsAt,
                endsAt: new Date(
                  season.endsAt.getTime() + SEASON_LENGTH_DAYS * 86400000,
                ),
              },
            });
            await tx.$executeRaw`UPDATE "battle_ratings" SET "elo" = ("elo" + 1200) / 2, "placementMatchesRemaining" = 5, "seasonNumber" = ${next.number}, "updatedAt" = ${now}`;
            return next;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        if (
          !['P2034', 'P2002'].includes(
            (error as { code?: string }).code ?? '',
          ) ||
          attempt === 2
        )
          throw error;
      }
    }
  }

  async getLeaderboard(): Promise<SeasonLeaderboardEntry[]> {
    const ratings = await this.db.battleRating.findMany({
      include: { user: { select: { username: true, avatar: true } } },
      orderBy: [{ elo: 'desc' }, { userId: 'asc' }],
    });
    ratings.sort(
      (left: SeasonBattleRatingRecord, right: SeasonBattleRatingRecord) => {
        const leftPending = left.placementMatchesRemaining > 0;
        const rightPending = right.placementMatchesRemaining > 0;
        if (leftPending !== rightPending) return leftPending ? 1 : -1;
        return leftPending
          ? left.user.username.localeCompare(right.user.username)
          : right.elo - left.elo || left.userId.localeCompare(right.userId);
      },
    );
    let visibleRank = 0;
    return ratings.map((rating: SeasonBattleRatingRecord) => ({
      rank: rating.placementMatchesRemaining > 0 ? null : ++visibleRank,
      username: rating.user.username,
      avatar: rating.user.avatar,
      elo: publicSeasonRating(rating.elo, rating.placementMatchesRemaining),
      tier:
        rating.placementMatchesRemaining > 0 ? null : tierForElo(rating.elo),
      placementMatchesRemaining: rating.placementMatchesRemaining,
      seasonNumber: rating.seasonNumber,
    }));
  }

  getArchive(seasonNumber: number) {
    return this.db.seasonArchive.findMany({
      where: { seasonNumber },
      orderBy: { rank: 'asc' },
    });
  }
}
