import { PrismaService } from '../../prisma/prisma.service';
import { FriendsService } from './friends.service';

describe('FriendsService', () => {
  it('returns activity feed items mapped from followed user IDs', async () => {
    const prisma = {
      follows: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ followingId: 'u2' }, { followingId: 'u3' }]),
      },
      activity: {
        findMany: jest.fn().mockResolvedValue([{ id: 'act-1', userId: 'u2' }]),
        count: jest.fn().mockResolvedValue(1),
      },
    };

    const service = new FriendsService(prisma as unknown as PrismaService);
    const feed = await service.getActivityFeed('u1', 10, 0);

    expect(feed).toEqual({
      items: [{ id: 'act-1', userId: 'u2' }],
      total: 1,
      followingCount: 2,
    });
    expect(prisma.activity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: { in: ['u2', 'u3'] } },
      }),
    );
  });

  it('short-circuits feed queries when user follows nobody', async () => {
    const prisma = {
      follows: { findMany: jest.fn().mockResolvedValue([]) },
      activity: { findMany: jest.fn(), count: jest.fn() },
    };

    const service = new FriendsService(prisma as unknown as PrismaService);
    const feed = await service.getActivityFeed('u1');

    expect(feed).toEqual({ items: [], total: 0, followingCount: 0 });
    expect(prisma.activity.findMany).not.toHaveBeenCalled();
  });
});
