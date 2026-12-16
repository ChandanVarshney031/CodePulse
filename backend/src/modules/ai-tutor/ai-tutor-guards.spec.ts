import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AiTutorController } from './ai-tutor.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('AiTutorController Guards (#7987)', () => {
  it('enforces JwtAuthGuard and throttling metadata on AiTutorController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      AiTutorController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard]);
    expect(
      Reflect.getMetadata('THROTTLER:LIMITdefault', AiTutorController),
    ).toBe(15);
    expect(
      Reflect.getMetadata('THROTTLER:TTLdefault', AiTutorController),
    ).toBe(60000);
  });
});
