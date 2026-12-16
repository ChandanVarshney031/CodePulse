jest.mock('./webauthn.service', () => ({
  WebAuthnService: class WebAuthnService {},
}));

import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { WebAuthnController } from './webauthn.controller';
import { WebAuthnService } from './webauthn.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

describe('WebAuthnController Guards & Ownership (#7988)', () => {
  it('keeps login endpoints public and guards registration/passkey routes with JwtAuthGuard', () => {
    for (const pubMethod of [
      'generateAuthenticationOptions',
      'verifyAuthenticationResponse',
    ] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        WebAuthnController.prototype,
        pubMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toBeUndefined();
    }

    for (const authMethod of [
      'generateRegistrationOptions',
      'verifyRegistrationResponse',
      'listUserPasskeys',
      'deletePasskey',
    ] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        WebAuthnController.prototype,
        authMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toEqual([JwtAuthGuard]);
    }
  });

  it('rejects cross-user passkey listing/deletion when authenticated user does not match requested userId', () => {
    const controller = new WebAuthnController(new WebAuthnService());
    expect(() =>
      controller.listUserPasskeys({ user: { id: 'user-1' } }, 'user-2'),
    ).toThrow(ForbiddenException);
    expect(() =>
      controller.deletePasskey({ user: { id: 'user-1' } }, 'user-2', 'cred-1'),
    ).toThrow(ForbiddenException);
  });
});
