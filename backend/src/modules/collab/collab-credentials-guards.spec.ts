import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { CollabVectorClockController } from './collab.controller';
import { CredentialsController } from '../credentials/credentials.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('Collab & Credentials Controllers Guards (#7989)', () => {
  it('enforces JwtAuthGuard on CollabVectorClockController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      CollabVectorClockController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard]);
  });

  it('enforces JwtAuthGuard on CredentialsController generation while keeping verify route public', () => {
    const genDescriptor = Object.getOwnPropertyDescriptor(
      CredentialsController.prototype,
      'generateCredential',
    );
    expect(
      Reflect.getMetadata(GUARDS_METADATA, genDescriptor?.value as object),
    ).toEqual([JwtAuthGuard]);

    const verifyDescriptor = Object.getOwnPropertyDescriptor(
      CredentialsController.prototype,
      'verifyCredential',
    );
    expect(
      Reflect.getMetadata(GUARDS_METADATA, verifyDescriptor?.value as object),
    ).toBeUndefined();
  });
});
