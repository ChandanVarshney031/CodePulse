import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ZkCredentialsController } from './zk-credentials.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('ZkCredentialsController Routing & Guards', () => {
  it('mounts under zk-credentials without duplicate api/v1 prefix', () => {
    const path: unknown = Reflect.getMetadata(
      PATH_METADATA,
      ZkCredentialsController,
    );
    expect(path).toBe('zk-credentials');
  });

  it('requires JwtAuthGuard on credential issuance (mintBadge)', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      ZkCredentialsController.prototype,
      'mintBadge',
    );
    const target = descriptor?.value as object;
    const guards: unknown = Reflect.getMetadata(GUARDS_METADATA, target);
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard]));
  });
});
