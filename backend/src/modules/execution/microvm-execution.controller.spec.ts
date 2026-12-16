import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { MicroVmExecutionController } from './microvm-execution.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('MicroVmExecutionController Routing & Guards', () => {
  it('mounts under execution/microvm without duplicate api/v1 prefix', () => {
    const path: unknown = Reflect.getMetadata(
      PATH_METADATA,
      MicroVmExecutionController,
    );
    expect(path).toBe('execution/microvm');
  });

  it('enforces JwtAuthGuard at controller level and Throttle on execution routes', () => {
    const guards: unknown = Reflect.getMetadata(
      GUARDS_METADATA,
      MicroVmExecutionController,
    );
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard]));

    const descriptor = Object.getOwnPropertyDescriptor(
      MicroVmExecutionController.prototype,
      'runCodeInMicroVm',
    );
    const runTarget = descriptor?.value as object;
    const throttleLimit: unknown = Reflect.getMetadata(
      'THROTTLER:LIMITdefault',
      runTarget,
    );
    expect(throttleLimit).toBe(20);
  });
});
