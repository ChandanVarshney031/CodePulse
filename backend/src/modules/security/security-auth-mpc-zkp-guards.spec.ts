import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ROLES_KEY, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import { Oauth21OpenidConnectController } from './oauth-21-openid-connect/oauth-21-openid-connect.controller';
import { WebauthnFido2PasskeyServerController } from './webauthn-fido2-passkey-server/webauthn-fido2-passkey-server.controller';
import { MultipartyComputationMpcShamirController } from './multiparty-computation-mpc-shamir/multiparty-computation-mpc-shamir.controller';
import { PostquantumHybridCryptographicHandshakeController } from './postquantum-hybrid-cryptographic-handshake/postquantum-hybrid-cryptographic-handshake.controller';
import { SignalProtocolEndtoendEncryptedController } from './signal-protocol-endtoend-encrypted/signal-protocol-endtoend-encrypted.controller';
import { CryptographicW3cVerifiableCredentialController } from './cryptographic-w3c-verifiable-credential/cryptographic-w3c-verifiable-credential.controller';
import { CryptographicHmacsha256WebhookSignerController } from './cryptographic-hmacsha256-webhook-signer/cryptographic-hmacsha256-webhook-signer.controller';

describe('Security Auth, OAuth, Passkey, MPC & ZKP Controllers Routing & Guards (#8012)', () => {
  it.each([
    [Oauth21OpenidConnectController, 'security/oauth-21-openid-connect'],
    [
      WebauthnFido2PasskeyServerController,
      'security/webauthn-fido2-passkey-server',
    ],
    [
      MultipartyComputationMpcShamirController,
      'security/multiparty-computation-mpc-shamir',
    ],
    [
      PostquantumHybridCryptographicHandshakeController,
      'security/postquantum-hybrid-cryptographic-handshake',
    ],
    [
      SignalProtocolEndtoendEncryptedController,
      'security/signal-protocol-endtoend-encrypted',
    ],
    [
      CryptographicW3cVerifiableCredentialController,
      'security/cryptographic-w3c-verifiable-credential',
    ],
    [
      CryptographicHmacsha256WebhookSignerController,
      'security/cryptographic-hmacsha256-webhook-signer',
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
