jest.mock('./friends.service', () => ({
  FriendsService: class FriendsService {},
}));

import 'reflect-metadata';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { FriendsController } from './friends.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('FriendsController Guards & Acting User (#7981)', () => {
  it('enforces JwtAuthGuard across FriendsController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      FriendsController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard]);
  });

  it('derives acting user from verified JWT claims instead of mockUserId', async () => {
    const followUser = jest.fn(async (actor: string, target: string) => ({
      actor,
      target,
    }));
    const getActivityFeed = jest.fn(async () => []);
    const controller = new FriendsController({
      followUser,
      getActivityFeed,
    } as never);

    await expect(controller.getActivityFeed({ user: {} })).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(
      controller.getGraphRecommendations({ user: { id: 'u1' } }, 'u2'),
    ).rejects.toThrow(ForbiddenException);

    await controller.followUser({ user: { id: 'u1' } }, 'target-9');
    expect(followUser).toHaveBeenCalledWith('u1', 'target-9');
  });
});
