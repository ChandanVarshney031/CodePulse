import 'reflect-metadata';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { KeysController } from './keys.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PreKeyService } from './prekey.service';

describe('KeysController Security & Route Ordering (Issue #7776)', () => {
  let controller: KeysController;
  let preKeyServiceMock: any;

  beforeEach(() => {
    preKeyServiceMock = {
      publishPreKeyBundle: jest.fn().mockResolvedValue({ success: true }),
      getPreKeyBundle: jest.fn().mockResolvedValue({ identityKey: 'id-key' }),
      getRemainingPreKeysCount: jest.fn().mockResolvedValue({ remaining: 10 }),
      storeEncryptedMessage: jest.fn().mockResolvedValue({ id: 'msg-1' }),
      getEncryptedMessages: jest.fn().mockResolvedValue([]),
      computeSafetyNumber: jest.fn().mockReturnValue('12345'),
    };
    controller = new KeysController(preKeyServiceMock as PreKeyService);
  });

  it('enforces JwtAuthGuard at controller level', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, KeysController);
    expect(guards).toContain(JwtAuthGuard);
  });

  it('registers static messages route before :userId parameter route', () => {
    const methodNames = Object.getOwnPropertyNames(KeysController.prototype);
    const messagesIndex = methodNames.indexOf('getEncryptedMessages');
    const userIdIndex = methodNames.indexOf('getPreKeyBundle');
    expect(messagesIndex).toBeGreaterThan(-1);
    expect(userIdIndex).toBeGreaterThan(-1);
    expect(messagesIndex).toBeLessThan(userIdIndex);

    expect(
      Reflect.getMetadata(PATH_METADATA, KeysController.prototype.getEncryptedMessages),
    ).toBe('messages');
  });

  it('rejects unauthenticated or cross-user PreKey bundle publishing', async () => {
    await expect(
      controller.publishPreKeyBundle({ userId: 'victim' } as any, {}),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      controller.publishPreKeyBundle(
        { userId: 'victim' } as any,
        { user: { id: 'attacker' } },
      ),
    ).rejects.toThrow(ForbiddenException);

    await controller.publishPreKeyBundle(
      { userId: 'alice' } as any,
      { user: { id: 'alice' } },
    );
    expect(preKeyServiceMock.publishPreKeyBundle).toHaveBeenCalledWith(
      'alice',
      expect.objectContaining({ userId: 'alice' }),
    );
  });

  it('requires authenticated senderId and prevents cross-recipient message enumeration', async () => {
    await expect(
      controller.storeEncryptedMessage({ ciphertext: 'abc' } as any, {}),
    ).rejects.toThrow(UnauthorizedException);

    await controller.storeEncryptedMessage(
      { ciphertext: 'abc' } as any,
      { user: { id: 'alice' } },
    );
    expect(preKeyServiceMock.storeEncryptedMessage).toHaveBeenCalledWith(
      'alice',
      expect.objectContaining({ ciphertext: 'abc' }),
    );

    await expect(
      controller.getEncryptedMessages('victim', undefined, 20, {
        user: { id: 'attacker' },
      }),
    ).rejects.toThrow(ForbiddenException);

    await controller.getEncryptedMessages(undefined, undefined, 20, {
      user: { id: 'alice' },
    });
    expect(preKeyServiceMock.getEncryptedMessages).toHaveBeenCalledWith({
      recipientId: 'alice',
      teamId: undefined,
      limit: 20,
    });
  });
});
