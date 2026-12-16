import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ROLES_KEY, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import { AwsKmsHashicorpVaultController } from './aws-kms-hashicorp-vault/aws-kms-hashicorp-vault.controller';
import { AutomatedRighttobeforgottenCryptographicUserController } from './automated-righttobeforgotten-cryptographic-user/automated-righttobeforgotten-cryptographic-user.controller';
import { EphemeralSpiffespireMutualTlsController } from './ephemeral-spiffespire-mutual-tls/ephemeral-spiffespire-mutual-tls.controller';
import { FinegrainedAttributebasedAccessControlController } from './finegrained-attributebased-access-control/finegrained-attributebased-access-control.controller';
import { ZerodowntimeDualkeySigningAutomatedController } from './zerodowntime-dualkey-signing-automated/zerodowntime-dualkey-signing-automated.controller';

describe('Security Vault, KMS & Zero-Trust Controllers Routing & Guards (#8011)', () => {
  it.each([
    [AwsKmsHashicorpVaultController, 'security/aws-kms-hashicorp-vault'],
    [
      AutomatedRighttobeforgottenCryptographicUserController,
      'security/automated-righttobeforgotten-cryptographic-user',
    ],
    [
      EphemeralSpiffespireMutualTlsController,
      'security/ephemeral-spiffespire-mutual-tls',
    ],
    [
      FinegrainedAttributebasedAccessControlController,
      'security/finegrained-attributebased-access-control',
    ],
    [
      ZerodowntimeDualkeySigningAutomatedController,
      'security/zerodowntime-dualkey-signing-automated',
    ],
  ])(
    '%p mounts under %s without duplicate api/v1 prefix and enforces ADMIN JwtAuthGuard + RolesGuard',
    (ControllerClass, expectedPath) => {
      const path: unknown = Reflect.getMetadata(PATH_METADATA, ControllerClass);
      expect(path).toBe(expectedPath);
      const guards: unknown = Reflect.getMetadata(
        GUARDS_METADATA,
        ControllerClass,
      );
      expect(guards).toEqual(
        expect.arrayContaining([JwtAuthGuard, RolesGuard]),
      );
      const roles: unknown = Reflect.getMetadata(ROLES_KEY, ControllerClass);
      expect(roles).toEqual(
        expect.arrayContaining([UserRole.ADMIN, UserRole.SUPER_ADMIN]),
      );
    },
  );
});
