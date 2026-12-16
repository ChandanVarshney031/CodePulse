jest.mock('../identity/verifiable-credentials.service', () => ({
  VerifiableCredentialsService: class VerifiableCredentialsService {},
}));

import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { BadRequestException } from '@nestjs/common';
import { GithubAppController } from './github-app.controller';
import { GithubAppService } from './github-app.service';
import { IdentityController } from '../identity/identity.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  RolesGuard,
  UserRole,
  ROLES_KEY,
} from '../../common/guards/roles.guard';

describe('GithubApp & Identity Controllers Guards (#7992)', () => {
  it('enforces JwtAuthGuard and ADMIN roles on GithubAppController token endpoint and rejects invalid installation_id', async () => {
    const classGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      GithubAppController,
    ) as unknown[];
    expect(classGuards).toEqual([JwtAuthGuard]);

    const descriptor = Object.getOwnPropertyDescriptor(
      GithubAppController.prototype,
      'getToken',
    );
    const tokenGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      descriptor?.value as object,
    ) as unknown[];
    const tokenRoles = Reflect.getMetadata(
      ROLES_KEY,
      descriptor?.value as object,
    ) as unknown[];
    expect(tokenGuards).toEqual([JwtAuthGuard, RolesGuard]);
    expect(tokenRoles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);

    const controller = new GithubAppController(new GithubAppService());
    await expect(controller.getToken('invalid')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('keeps DID/verification routes public and enforces ADMIN guards on IdentityController credential issuance', () => {
    for (const pubMethod of [
      'verifyCredential',
      'getDidDocument',
      'verifyCredentialById',
    ] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        IdentityController.prototype,
        pubMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toBeUndefined();
    }

    const issueDescriptor = Object.getOwnPropertyDescriptor(
      IdentityController.prototype,
      'issueBadgeCredential',
    );
    expect(
      Reflect.getMetadata(GUARDS_METADATA, issueDescriptor?.value as object),
    ).toEqual([JwtAuthGuard, RolesGuard]);
    expect(
      Reflect.getMetadata(ROLES_KEY, issueDescriptor?.value as object),
    ).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
  });
});
