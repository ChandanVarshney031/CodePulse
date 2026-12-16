jest.mock('../cloud/finops-reaper.service', () => ({
  FinOpsReaperService: class FinOpsReaperService {},
}));

import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { CloudController } from '../cloud/cloud.controller';
import { ExecutionController } from './execution.controller';
import { SandboxIpcController } from './sandbox-ipc.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  RolesGuard,
  UserRole,
  ROLES_KEY,
} from '../../common/guards/roles.guard';

describe('Cloud, Execution & SandboxIpc Controllers Guards (#7991)', () => {
  it('enforces ADMIN JwtAuthGuard + RolesGuard on CloudController and SandboxIpcController', () => {
    for (const ctrl of [CloudController, SandboxIpcController]) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, ctrl) as unknown[];
      const roles = Reflect.getMetadata(ROLES_KEY, ctrl) as unknown[];
      expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
      expect(roles).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
    }
  });

  it('enforces JwtAuthGuard on ExecutionController and ADMIN roles on benchmark/node inspection endpoints', () => {
    const classGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      ExecutionController,
    ) as unknown[];
    expect(classGuards).toEqual([JwtAuthGuard]);

    for (const adminMethod of [
      'benchmarkColdStart',
      'getGrpcNodesStatus',
      'benchmarkGrpc',
    ] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        ExecutionController.prototype,
        adminMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toEqual([JwtAuthGuard, RolesGuard]);
      expect(
        Reflect.getMetadata(ROLES_KEY, descriptor?.value as object),
      ).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
    }
  });
});
