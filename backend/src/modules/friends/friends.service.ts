import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DeveloperGraphService,
  GraphRecommendationResult,
} from '../graph/developer-graph.service';

export interface FollowEdgeRecord {
  id?: string;
  followerId: string;
  followingId: string;
}

export interface FollowingIdRow {
  followingId: string;
}

export interface ActivityFeedItem {
  id: string;
  userId: string;
  createdAt?: Date;
}

interface FriendsPrismaAdapter {
  follows: {
    create(args: {
      data: { followerId: string; followingId: string };
    }): Promise<FollowEdgeRecord>;
    delete(args: {
      where: {
        followerId_followingId: { followerId: string; followingId: string };
      };
    }): Promise<FollowEdgeRecord>;
    findMany(args: {
      where: { followingId?: string; followerId?: string };
      include?: Record<string, unknown>;
      select?: { followingId: boolean };
    }): Promise<Array<FollowEdgeRecord & FollowingIdRow>>;
  };
  activity: {
    findMany(args: {
      where: { userId: { in: string[] } };
      include: Record<string, unknown>;
      orderBy: { createdAt: 'desc' };
      take: number;
      skip: number;
    }): Promise<ActivityFeedItem[]>;
    count(args: { where: { userId: { in: string[] } } }): Promise<number>;
  };
}

@Injectable()
export class FriendsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly graphService?: DeveloperGraphService,
  ) {}

  private get db(): FriendsPrismaAdapter {
    return this.prisma as unknown as FriendsPrismaAdapter;
  }

  async followUser(followerId: string, followingId: string) {
    const result = await this.db.follows.create({
      data: {
        followerId,
        followingId,
      },
    });

    // Asynchronously synchronize FOLLOWS edge in developer graph
    if (this.graphService) {
      void this.graphService
        .upsertFollowsEdge(followerId, followingId)
        .catch(() => {});
    }

    return result;
  }

  async unfollowUser(followerId: string, followingId: string) {
    const result = await this.db.follows.delete({
      where: {
        followerId_followingId: {
          followerId,
          followingId,
        },
      },
    });

    if (this.graphService) {
      void this.graphService
        .removeFollowsEdge(followerId, followingId)
        .catch(() => {});
    }

    return result;
  }

  async getGraphRecommendations(
    userId: string,
    limit = 10,
  ): Promise<GraphRecommendationResult[]> {
    if (this.graphService) {
      return this.graphService.getPeerRecommendations(userId, limit);
    }
    return [];
  }

  async getFollowers(userId: string) {
    return this.db.follows.findMany({
      where: { followingId: userId },
      include: {
        follower: { select: { id: true, username: true, avatar: true } },
      },
    });
  }

  async getFollowing(userId: string) {
    return this.db.follows.findMany({
      where: { followerId: userId },
      include: {
        following: { select: { id: true, username: true, avatar: true } },
      },
    });
  }

  /**
   * Queries chronological activities belonging to users that the specified user follows.
   */
  async getActivityFeed(userId: string, limit = 20, offset = 0) {
    const following = await this.db.follows.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    });

    const followingIds = following.map((f: FollowingIdRow) => f.followingId);

    if (followingIds.length === 0) {
      return {
        items: [],
        total: 0,
        followingCount: 0,
      };
    }

    const [items, total] = await Promise.all([
      this.db.activity.findMany({
        where: {
          userId: { in: followingIds },
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              name: true,
              avatar: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.db.activity.count({
        where: {
          userId: { in: followingIds },
        },
      }),
    ]);

    return {
      items,
      total,
      followingCount: followingIds.length,
    };
  }
}
