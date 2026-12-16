jest.mock('./badges.service', () => ({
  BadgesService: class BadgesService {},
}));
jest.mock('../levels/levels.service', () => ({
  LevelsService: class LevelsService {
    checkAndLevelUp = jest.fn(async (userId: string) => ({ userId }));
  },
}));

import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { BadgesController } from './badges.controller';
import { LevelsController } from '../levels/levels.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  RolesGuard,
  UserRole,
  ROLES_KEY,
} from '../../common/guards/roles.guard';

describe('BadgesController & LevelsController Guards (#7985)', () => {
  it('enforces ADMIN guards on BadgesController.awardBadge while keeping read routes open', () => {
    for (const pubMethod of [
      'getAllBadges',
      'getUserBadges',
      'exportBadgeCredential',
    ] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        BadgesController.prototype,
        pubMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toBeUndefined();
    }

    const awardDescriptor = Object.getOwnPropertyDescriptor(
      BadgesController.prototype,
      'awardBadge',
    );
    expect(
      Reflect.getMetadata(GUARDS_METADATA, awardDescriptor?.value as object),
    ).toEqual([JwtAuthGuard, RolesGuard]);
    expect(
      Reflect.getMetadata(ROLES_KEY, awardDescriptor?.value as object),
    ).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  });

  it('enforces JwtAuthGuard and user ownership on LevelsController.checkLevelUp', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      LevelsController.prototype,
      'checkLevelUp',
    );
    expect(
      Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
    ).toEqual([JwtAuthGuard]);

    const levelsCtrl = new LevelsController({
      checkAndLevelUp: jest.fn(async (userId: string) => ({ userId })),
    } as never);
    await expect(
      levelsCtrl.checkLevelUp('other-user', { user: { id: 'user-1' } }),
    ).rejects.toThrow(ForbiddenException);
  });
});
