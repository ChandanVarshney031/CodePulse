import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { AiController } from './ai.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('AiController Routing & Guards', () => {
  it('mounts under ai without duplicate api/v1 prefix', () => {
    const path: unknown = Reflect.getMetadata(PATH_METADATA, AiController);
    expect(path).toBe('ai');
  });

  it('enforces JwtAuthGuard at controller level', () => {
    const guards: unknown = Reflect.getMetadata(GUARDS_METADATA, AiController);
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard]));
  });
});
