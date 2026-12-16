jest.mock('./battle-pass.service', () => ({
  BattlePassService: class BattlePassService {},
}));

import 'reflect-metadata';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { BattlePassController } from './battle-pass.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('BattlePassController Guards & Claims (#7984)', () => {
  it('enforces JwtAuthGuard across BattlePassController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      BattlePassController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard]);
  });

  it('derives userId strictly from verified JWT claims and rejects spoofing', () => {
    const recordXpEvent = jest.fn((p) => p);
    const controller = new BattlePassController({ recordXpEvent } as never);

    expect(() =>
      controller.getProgress({ user: {} }, undefined, '1'),
    ).toThrow(UnauthorizedException);

    expect(() =>
      controller.recordXpEvent(
        { user: { id: 'user-1' } },
        { userId: 'victim', source: 'DAILY_CHALLENGE' },
      ),
    ).toThrow(ForbiddenException);

    controller.recordXpEvent(
      { user: { id: 'user-1' } },
      { source: 'DAILY_CHALLENGE', count: 1 },
    );
    expect(recordXpEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
    );
  });
});
