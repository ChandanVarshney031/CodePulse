import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { LeaderboardsCqrsController } from './leaderboards-cqrs.controller';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  ROLES_KEY,
  RolesGuard,
  UserRole,
} from '../../../common/guards/roles.guard';

describe('LeaderboardsCqrsController Routing & Guards', () => {
  it('mounts under leaderboards/cqrs without duplicate api/v1 prefix', () => {
    const path: unknown = Reflect.getMetadata(
      PATH_METADATA,
      LeaderboardsCqrsController,
    );
    expect(path).toBe('leaderboards/cqrs');
  });

  it('protects CQRS command and reconciliation endpoints with JwtAuthGuard and ADMIN RolesGuard', () => {
    const guardedMethods = [
      'recordMatch',
      'syncCommits',
      'triggerReconcile',
      'getReconcileStatus',
    ] as const;

    for (const methodName of guardedMethods) {
      const descriptor = Object.getOwnPropertyDescriptor(
        LeaderboardsCqrsController.prototype,
        methodName,
      );
      const target = descriptor?.value as object;
      const guards: unknown = Reflect.getMetadata(GUARDS_METADATA, target);
      expect(guards).toEqual(
        expect.arrayContaining([JwtAuthGuard, RolesGuard]),
      );
      const roles: unknown = Reflect.getMetadata(ROLES_KEY, target);
      expect(roles).toEqual(
        expect.arrayContaining([UserRole.ADMIN, UserRole.SUPER_ADMIN]),
      );
    }
  });
});
