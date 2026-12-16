jest.mock('./shadow-coding.service', () => ({
  ShadowCodingService: class ShadowCodingService {
    updateProfile = jest.fn(async (id: string) => ({ id }));
    createSession = jest.fn(async (apprenticeId: string) => ({ apprenticeId }));
  },
}));

import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { MentorshipController } from './mentorship.controller';
import { ShadowCodingService } from './shadow-coding.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('MentorshipController Guards & Ownership (#7986)', () => {
  it('enforces JwtAuthGuard across MentorshipController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      MentorshipController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard]);
  });

  it('binds acting user to authenticated JWT claims and rejects cross-user spoofing', async () => {
    const mockShadow = {
      updateProfile: jest.fn(async (id: string) => ({ id })),
      createSession: jest.fn(async (apprenticeId: string) => ({ apprenticeId })),
    };
    const controller = new MentorshipController(mockShadow as never);
    await expect(
      controller.updateProfile('user-2', {}, { user: { id: 'user-1' } }),
    ).rejects.toThrow(ForbiddenException);

    const created = await controller.createSession('', {} as never, {
      user: { id: 'user-1' },
    });
    expect(created).toEqual({ apprenticeId: 'user-1' });
  });
});
