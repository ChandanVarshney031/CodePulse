import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { FinOpsController } from './finops.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ROLES_KEY,
  RolesGuard,
  UserRole,
} from '../../common/guards/roles.guard';

describe('FinOpsController Routing & Admin Guards', () => {
  it('mounts under finops without duplicate api/v1 prefix', () => {
    const path: unknown = Reflect.getMetadata(PATH_METADATA, FinOpsController);
    expect(path).toBe('finops');
  });

  it('enforces JwtAuthGuard and ADMIN RolesGuard at controller level', () => {
    const guards: unknown = Reflect.getMetadata(
      GUARDS_METADATA,
      FinOpsController,
    );
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));

    const roles: unknown = Reflect.getMetadata(ROLES_KEY, FinOpsController);
    expect(roles).toEqual(
      expect.arrayContaining([UserRole.ADMIN, UserRole.SUPER_ADMIN]),
    );
    expect(roles).not.toContain(UserRole.USER);
  });
});
