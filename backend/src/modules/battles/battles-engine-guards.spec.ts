import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { LeakyBucketManaController } from './engine/leaky-bucket-mana.controller';
import { JitterBufferController } from './network/jitter-buffer.controller';
import { ChandyLamportController } from './snapshot/chandy-lamport.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  RolesGuard,
  UserRole,
  ROLES_KEY,
} from '../../common/guards/roles.guard';

describe('Battles Simulation & Snapshot Controllers Guards (#7993)', () => {
  it('enforces ADMIN JwtAuthGuard + RolesGuard across LeakyBucketMana, JitterBuffer & ChandyLamport', () => {
    for (const ctrl of [
      LeakyBucketManaController,
      JitterBufferController,
      ChandyLamportController,
    ]) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, ctrl) as unknown[];
      const roles = Reflect.getMetadata(ROLES_KEY, ctrl) as unknown[];
      expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
      expect(roles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
    }
  });
});
