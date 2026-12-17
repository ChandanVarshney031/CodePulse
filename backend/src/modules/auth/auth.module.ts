import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { SyncModule } from '../sync/sync.module';
import { TokenBlacklistService } from './token-blacklist.service';
import { AttestationValidatorService } from './attestation-validator.service';
import { PasskeyService } from './passkey.service';
import { PasskeyController } from './passkey.controller';
import { WebAuthnService } from './webauthn.service';
import { WebAuthnController } from './webauthn.controller';
import { SamlSsoService } from './saml-sso.service';
import { Fido2AttestationService } from './fido2-attestation.service';
import { GithubOAuthStateService } from './github-oauth-state.service';
import { TwoFactorService } from './two-factor.service';

import { CryptoModule } from '../crypto/crypto.module';
import { PostQuantumJwtService } from './jwt.service';

import { KeysController } from './keys.controller';
import { PreKeyService } from './prekey.service';
import { ApiKeyController } from './api-key.controller';
import { ApiKeyService } from './api-key.service';
import { ApiKeyGuard } from '../../common/guards/api-key.guard';
import { BruteForceService } from './brute-force.service';
import { BruteForceGuard } from './guards/brute-force.guard';
import { GdprShredderService } from './gdpr-shredder.service';

import { OAuthPkceService } from './oauth-pkce.service';
import { TokenRotationService } from './token-rotation.service';

import { SessionMeshService } from './session-mesh.service';
import { SessionService } from './session.service';



@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>('JWT_SECRET');
        if (!secret) {
          throw new Error(
            'FATAL: JWT_SECRET environment variable is required to start the application.',
          );
        }
        return {
          secret,
          signOptions: {
            expiresIn: configService.get('JWT_EXPIRES_IN', '15m'),
          },
        };
      },
    }),
    SyncModule,
    CryptoModule,
  ],
  controllers: [
    AuthController,
    PasskeyController,
    WebAuthnController,
    KeysController,
    ApiKeyController,
  ],
  providers: [
    AuthService,
    JwtStrategy,
    TokenBlacklistService,
    AttestationValidatorService,
    PasskeyService,
    SamlSsoService,
    Fido2AttestationService,
    GithubOAuthStateService,
    TwoFactorService,
    PostQuantumJwtService,
    PreKeyService,
    ApiKeyService,
    ApiKeyGuard,
    BruteForceService,
    BruteForceGuard,
    GdprShredderService,

    WebAuthnService,

    OAuthPkceService,
    TokenRotationService,

    SessionMeshService,
    SessionService,
  ],
  exports: [
    AuthService,
    TwoFactorService,
    JwtModule,
    TokenBlacklistService,
    AttestationValidatorService,
    PasskeyService,
    SamlSsoService,
    GithubOAuthStateService,
    PostQuantumJwtService,
    PreKeyService,
    ApiKeyService,
    ApiKeyGuard,
    BruteForceService,
    BruteForceGuard,
    GdprShredderService,

    WebAuthnService,

    OAuthPkceService,
    TokenRotationService,

    SessionMeshService,
    SessionService,
  ],
})
export class AuthModule {}
